import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { jsonSafe } from "../lib/json.js";
import { hashToken, secureToken } from "../lib/security.js";
import { createSession, hashPassword, requireUser, revokeCurrentSession, rotateSession, verifyPassword } from "../services/auth.service.js";

const credentials = z.object({
  email: z.string().trim().email().max(255),
  username: z.string().trim().min(3).max(24).regex(/^[\p{L}\p{N}_-]+$/u),
  password: z.string().min(10).max(128),
});

export async function authRoutes(app: FastifyInstance) {
  app.post("/auth/register", { config: { rateLimit: { max: 5, timeWindow: "10 minutes" } } }, async (request, reply) => {
    const input = credentials.parse(request.body);
    const id = randomUUID();
    const passwordHash = await hashPassword(input.password);
    const user = await prisma.user.create({
      data: {
        id, email: input.email.toLocaleLowerCase("fr-FR"), username: input.username, passwordHash,
        wallet: {
          create: {
            balance: 1000n,
            entries: {
              create: {
                amount: 1000n, balanceBefore: 0n, balanceAfter: 1000n,
                type: "SYSTEM_REWARD", originType: "Registration", originId: id,
                idempotencyKey: `welcome:${id}`, metadata: { reason: "starting_balance" },
              },
            },
          },
        },
      },
      select: { id: true, email: true, username: true, role: true, level: true, xp: true },
    });
    await createSession(user.id, request, reply);
    reply.code(201).send(user);
  });

  app.post("/auth/login", { config: { rateLimit: { max: 10, timeWindow: "10 minutes" } } }, async (request, reply) => {
    const input = z.object({ identifier: z.string().trim().min(3).max(255), password: z.string().min(1).max(128) }).parse(request.body);
    const normalized = input.identifier.toLocaleLowerCase("fr-FR");
    const user = await prisma.user.findFirst({ where: { OR: [{ email: normalized }, { username: input.identifier }] } });
    if (!user || !(await verifyPassword(user.passwordHash, input.password)) || user.status !== "ACTIVE") {
      throw Object.assign(new Error("Invalid credentials"), { statusCode: 401 });
    }
    await createSession(user.id, request, reply);
    return { id: user.id, username: user.username, role: user.role };
  });

  app.post("/auth/refresh", { config: { rateLimit: { max: 30, timeWindow: "10 minutes" } } }, async (request, reply) => {
    await rotateSession(request, reply);
    return { ok: true };
  });

  app.post("/auth/logout", async (request, reply) => {
    await revokeCurrentSession(request, reply);
    return { ok: true };
  });

  app.post("/auth/request-password-reset", { config: { rateLimit: { max: 5, timeWindow: "1 hour" } } }, async (request) => {
    const { email } = z.object({ email: z.string().email() }).parse(request.body);
    const user = await prisma.user.findUnique({ where: { email: email.toLocaleLowerCase("fr-FR") } });
    if (user && user.status === "ACTIVE") {
      const raw = secureToken(32);
      await prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + 30 * 60_000) } });
      // Email transport is intentionally external; never expose the raw token in production responses.
      request.log.info({ userId: user.id, resetToken: process.env.NODE_ENV === "development" ? raw : "[redacted]" }, "password reset requested");
    }
    return { ok: true, message: "Si ce compte existe, un lien de réinitialisation sera envoyé." };
  });

  app.post("/auth/reset-password", async (request) => {
    const input = z.object({ token: z.string().min(20), password: z.string().min(10).max(128) }).parse(request.body);
    const token = await prisma.passwordResetToken.findUnique({ where: { tokenHash: hashToken(input.token) } });
    if (!token || token.usedAt || token.expiresAt <= new Date()) throw Object.assign(new Error("Reset token is invalid or expired"), { statusCode: 400 });
    const passwordHash = await hashPassword(input.password);
    await prisma.$transaction([
      prisma.user.update({ where: { id: token.userId }, data: { passwordHash } }),
      prisma.passwordResetToken.update({ where: { id: token.id }, data: { usedAt: new Date() } }),
      prisma.session.updateMany({ where: { userId: token.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    return { ok: true };
  });

  app.get("/me", async (request) => {
    const auth = await requireUser(request);
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: auth.id },
      select: { id: true, username: true, email: true, avatarUrl: true, role: true, level: true, xp: true, wins: true, losses: true, createdAt: true, wallet: { select: { balance: true } } },
    });
    return jsonSafe(user);
  });

  app.delete("/me", async (request, reply) => {
    const auth = await requireUser(request);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: auth.id },
        data: {
          status: "DELETED",
          role: "USER",
          email: `deleted+${auth.id}@invalid.wikicard`,
          username: `deleted_${auth.id.replaceAll("-", "").slice(0, 12)}`,
          avatarUrl: null,
          emailVerifiedAt: null,
          passwordHash: await hashPassword(secureToken(48)),
        },
      });
      await tx.guild.updateMany({ where: { ownerId: auth.id, active: true }, data: { active: false } });
      await tx.session.deleteMany({ where: { userId: auth.id } });
      await tx.passwordResetToken.deleteMany({ where: { userId: auth.id } });
      await tx.notification.deleteMany({ where: { userId: auth.id } });
      await tx.auditLog.updateMany({
        where: { targetType: "User", targetId: auth.id, action: "USER_UPDATE" },
        data: {
          reason: "Historique d'identité anonymisé après suppression du compte",
          before: { redacted: true },
          after: { redacted: true },
        },
      });
      await tx.auditLog.create({ data: { actorUserId: auth.id, action: "ACCOUNT_DELETE", targetType: "User", targetId: auth.id, reason: "User requested account deletion", metadata: { directIdentifiersRemoved: true } } });
    });
    await revokeCurrentSession(request, reply);
    return { ok: true };
  });
}
