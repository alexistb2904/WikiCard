import argon2 from "argon2";
import type { FastifyReply, FastifyRequest } from "fastify";
import { env, isProduction } from "../lib/config.js";
import { prisma } from "../lib/prisma.js";
import { hashIp, hashToken, secureToken } from "../lib/security.js";

const cookieBase = {
  httpOnly: true,
  secure: isProduction,
  sameSite: "lax" as const,
  path: "/",
};

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 3, parallelism: 1 });
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  return argon2.verify(hash, password);
}

export async function createSession(userId: string, request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const access = secureToken();
  const refresh = secureToken(48);
  const now = Date.now();
  const expiresAt = new Date(now + env.SESSION_TTL_SECONDS * 1000);
  const refreshExpiresAt = new Date(now + env.REFRESH_TTL_SECONDS * 1000);

  await prisma.session.create({
    data: {
      userId,
      accessTokenHash: hashToken(access),
      refreshTokenHash: hashToken(refresh),
      expiresAt,
      refreshExpiresAt,
      ipHash: hashIp(request.ip),
      userAgent: request.headers["user-agent"]?.slice(0, 500) ?? null,
    },
  });
  reply.setCookie(env.SESSION_COOKIE_NAME, access, { ...cookieBase, maxAge: env.SESSION_TTL_SECONDS });
  reply.setCookie(env.REFRESH_COOKIE_NAME, refresh, { ...cookieBase, maxAge: env.REFRESH_TTL_SECONDS });
}

export async function requireUser(request: FastifyRequest): Promise<{ id: string; role: "USER" | "VIP" | "ADMIN"; username: string }> {
  const token = request.cookies[env.SESSION_COOKIE_NAME];
  if (!token) throw Object.assign(new Error("Authentication required"), { statusCode: 401 });
  const session = await prisma.session.findUnique({
    where: { accessTokenHash: hashToken(token) },
    include: { user: { select: { id: true, role: true, username: true, status: true } } },
  });
  if (!session || session.revokedAt || session.expiresAt <= new Date() || session.user.status !== "ACTIVE") {
    throw Object.assign(new Error("Session expired"), { statusCode: 401 });
  }
  void prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
  return session.user;
}

export async function requireAdmin(request: FastifyRequest) {
  const user = await requireUser(request);
  if (user.role !== "ADMIN") throw Object.assign(new Error("Admin access required"), { statusCode: 403 });
  return user;
}

export async function rotateSession(request: FastifyRequest, reply: FastifyReply): Promise<{ userId: string }> {
  const refresh = request.cookies[env.REFRESH_COOKIE_NAME];
  if (!refresh) throw Object.assign(new Error("Refresh token required"), { statusCode: 401 });
  const session = await prisma.session.findUnique({
    where: { refreshTokenHash: hashToken(refresh) },
    include: { user: { select: { id: true, status: true } } },
  });
  if (!session || session.revokedAt || session.refreshExpiresAt <= new Date() || session.user.status !== "ACTIVE") {
    throw Object.assign(new Error("Refresh session expired"), { statusCode: 401 });
  }
  await prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
  await createSession(session.userId, request, reply);
  return { userId: session.userId };
}

export async function revokeCurrentSession(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const access = request.cookies[env.SESSION_COOKIE_NAME];
  if (access) await prisma.session.updateMany({ where: { accessTokenHash: hashToken(access), revokedAt: null }, data: { revokedAt: new Date() } });
  reply.clearCookie(env.SESSION_COOKIE_NAME, cookieBase);
  reply.clearCookie(env.REFRESH_COOKIE_NAME, cookieBase);
}
