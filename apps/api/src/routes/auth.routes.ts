import { randomUUID } from "node:crypto";
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from "@simplewebauthn/server";
import type { AuthenticationResponseJSON, RegistrationResponseJSON, AuthenticatorTransportFuture } from "@simplewebauthn/server";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { jsonSafe } from "../lib/json.js";
import { hashToken, secureToken } from "../lib/security.js";
import { env } from "../lib/config.js";
import { redis } from "../lib/redis.js";
import { createSession, hashPassword, requireUser, revokeCurrentSession, rotateSession, verifyPassword } from "../services/auth.service.js";
import { createCaptchaChallenge, verifyCaptchaChallenge, type CaptchaPurpose } from "../services/captcha.service.js";

const credentials = z.object({
	email: z.string().trim().email().max(255),
	username: z
		.string()
		.trim()
		.min(3)
		.max(24)
		.regex(/^[\p{L}\p{N}_-]+$/u),
	password: z.string().min(10).max(128),
	rememberMe: z.boolean().optional().default(false),
	ageConfirmed: z.boolean().optional().default(false),
	captchaId: z.string().uuid().optional(),
	captchaAnswer: z.string().trim().min(1).max(20).optional(),
	website: z.string().max(0).optional().default(""),
});

const webOrigin = new URL(env.WEB_ORIGIN);
const rpID = webOrigin.hostname;
const challengeKey = (id: string) => `wikicard:passkey:${id}`;
const invalidPasskey = () => Object.assign(new Error("Passkey invalide ou expirée"), { statusCode: 400 });
const passkeyResponse = <T>() =>
	z.custom<T>(
		(value) =>
			value !== null &&
			typeof value === "object" &&
			"id" in value &&
			typeof value.id === "string" &&
			"response" in value &&
			value.response !== null &&
			typeof value.response === "object"
	);

async function verifyHuman(input: { captchaId?: string; captchaAnswer?: string; website?: string }, purpose: CaptchaPurpose): Promise<void> {
	if (input.website) throw Object.assign(new Error("Requête invalide"), { statusCode: 400 });
	if (env.NODE_ENV === "test") return;
	if (!input.captchaId || !input.captchaAnswer) throw Object.assign(new Error("Veuillez compléter la vérification anti-bot."), { statusCode: 400 });
	await verifyCaptchaChallenge({ id: input.captchaId, answer: input.captchaAnswer, purpose });
}

export async function authRoutes(app: FastifyInstance) {
	app.get("/auth/captcha", { config: { rateLimit: { max: 20, timeWindow: "10 minutes" } } }, async (request, reply) => {
		const { purpose } = z.object({ purpose: z.enum(["login", "register"]) }).parse(request.query);
		const challenge = await createCaptchaChallenge(purpose);
		reply.header("cache-control", "no-store, max-age=0");
		reply.header("x-robots-tag", "noindex, nofollow");
		return challenge;
	});
	app.patch("/me/username", async (request) => {
		const auth = await requireUser(request);
		const { username } = z.object({ username: credentials.shape.username }).parse(request.body);
		const existing = await prisma.user.findUnique({ where: { username }, select: { id: true } });
		if (existing && existing.id !== auth.id) throw Object.assign(new Error("Ce pseudo est déjà utilisé"), { statusCode: 409 });
		return prisma.user.update({ where: { id: auth.id }, data: { username }, select: { username: true } });
	});

	app.patch("/me/password", { config: { rateLimit: { max: 5, timeWindow: "10 minutes" } } }, async (request) => {
		const auth = await requireUser(request);
		const { currentPassword, newPassword } = z.object({ currentPassword: z.string().min(1), newPassword: credentials.shape.password }).parse(request.body);
		const user = await prisma.user.findUniqueOrThrow({ where: { id: auth.id }, select: { passwordHash: true } });
		if (!(await verifyPassword(user.passwordHash, currentPassword))) throw Object.assign(new Error("Mot de passe actuel incorrect"), { statusCode: 403 });
		await prisma.$transaction([
			prisma.user.update({ where: { id: auth.id }, data: { passwordHash: await hashPassword(newPassword) } }),
			prisma.session.updateMany({
				where: { userId: auth.id, revokedAt: null, accessTokenHash: { not: hashToken(request.cookies[env.SESSION_COOKIE_NAME] ?? "") } },
				data: { revokedAt: new Date() },
			}),
		]);
		return { ok: true };
	});

	app.get("/me/passkeys", async (request) => {
		const auth = await requireUser(request);
		return prisma.passkey.findMany({ where: { userId: auth.id }, select: { id: true, createdAt: true, lastUsedAt: true }, orderBy: { createdAt: "desc" } });
	});

	app.post("/me/passkeys/options", { config: { rateLimit: { max: 5, timeWindow: "10 minutes" } } }, async (request) => {
		const auth = await requireUser(request);
		const { password } = z.object({ password: z.string().min(1) }).parse(request.body);
		const user = await prisma.user.findUniqueOrThrow({ where: { id: auth.id } });
		if (!(await verifyPassword(user.passwordHash, password))) throw Object.assign(new Error("Mot de passe incorrect"), { statusCode: 403 });
		const existing = await prisma.passkey.findMany({ where: { userId: auth.id }, select: { id: true, transports: true } });
		const options = await generateRegistrationOptions({
			rpName: "WikiCard",
			rpID,
			userID: new TextEncoder().encode(auth.id),
			userName: user.username,
			attestationType: "none",
			authenticatorSelection: { residentKey: "required", userVerification: "required" },
			excludeCredentials: existing.map((key) => ({ id: key.id, transports: key.transports as AuthenticatorTransportFuture[] })),
		});
		const flowId = randomUUID();
		await redis.setex(challengeKey(flowId), 300, JSON.stringify({ challenge: options.challenge, userId: auth.id, kind: "register" }));
		return { flowId, options };
	});

	app.post("/me/passkeys/verify", async (request, reply) => {
		const auth = await requireUser(request);
		const { flowId, response } = z.object({ flowId: z.string().uuid(), response: passkeyResponse<RegistrationResponseJSON>() }).parse(request.body);
		const raw = await redis.getdel(challengeKey(flowId));
		if (!raw) throw invalidPasskey();
		const flow = JSON.parse(raw) as { challenge: string; userId: string; kind: string };
		if (flow.kind !== "register" || flow.userId !== auth.id) throw invalidPasskey();
		const result = await verifyRegistrationResponse({
			response,
			expectedChallenge: flow.challenge,
			expectedOrigin: webOrigin.origin,
			expectedRPID: rpID,
			requireUserVerification: true,
		}).catch(() => {
			throw invalidPasskey();
		});
		if (!result.verified) throw invalidPasskey();
		const key = result.registrationInfo.credential;
		await prisma.passkey.create({ data: { id: key.id, userId: auth.id, publicKey: Buffer.from(key.publicKey), counter: key.counter, transports: key.transports ?? [] } });
		return reply.code(201).send({ ok: true });
	});

	app.post("/auth/passkey/options", { config: { rateLimit: { max: 10, timeWindow: "10 minutes" } } }, async () => {
		const options = await generateAuthenticationOptions({ rpID, userVerification: "required" });
		const flowId = randomUUID();
		await redis.setex(challengeKey(flowId), 300, JSON.stringify({ challenge: options.challenge, kind: "login" }));
		return { flowId, options };
	});

	app.post("/auth/passkey/verify", { config: { rateLimit: { max: 10, timeWindow: "10 minutes" } } }, async (request, reply) => {
		const { flowId, response, rememberMe } = z
			.object({ flowId: z.string().uuid(), response: passkeyResponse<AuthenticationResponseJSON>(), rememberMe: z.boolean().optional().default(false) })
			.parse(request.body);
		const raw = await redis.getdel(challengeKey(flowId));
		if (!raw) throw invalidPasskey();
		const flow = JSON.parse(raw) as { challenge: string; kind: string };
		if (flow.kind !== "login") throw invalidPasskey();
		const key = await prisma.passkey.findUnique({ where: { id: response.id }, include: { user: { select: { id: true, username: true, status: true } } } });
		if (!key || key.user.status !== "ACTIVE") throw invalidPasskey();
		const result = await verifyAuthenticationResponse({
			response,
			expectedChallenge: flow.challenge,
			expectedOrigin: webOrigin.origin,
			expectedRPID: rpID,
			credential: { id: key.id, publicKey: new Uint8Array(key.publicKey), counter: key.counter, transports: key.transports as AuthenticatorTransportFuture[] },
			requireUserVerification: true,
		}).catch(() => {
			throw invalidPasskey();
		});
		if (!result.verified) throw invalidPasskey();
		await prisma.passkey.update({ where: { id: key.id }, data: { counter: result.authenticationInfo.newCounter, lastUsedAt: new Date() } });
		await createSession(key.userId, request, reply, { rememberMe });
		return { id: key.user.id, username: key.user.username };
	});
	app.post("/auth/register", { config: { rateLimit: { max: 5, timeWindow: "10 minutes" } } }, async (request, reply) => {
		const input = credentials.parse(request.body);
		await verifyHuman(input, "register");
		if (env.NODE_ENV !== "test" && !input.ageConfirmed) throw Object.assign(new Error("Vous devez confirmer avoir au moins 18 ans."), { statusCode: 400 });
		const id = randomUUID();
		const passwordHash = await hashPassword(input.password);
		const user = await prisma.user.create({
			data: {
				id,
				email: input.email.toLocaleLowerCase("fr-FR"),
				username: input.username,
				passwordHash,
				wallet: {
					create: {
						balance: 1000n,
						entries: {
							create: {
								amount: 1000n,
								balanceBefore: 0n,
								balanceAfter: 1000n,
								type: "SYSTEM_REWARD",
								originType: "Registration",
								originId: id,
								idempotencyKey: `welcome:${id}`,
								metadata: { reason: "starting_balance" },
							},
						},
					},
				},
			},
			select: { id: true, email: true, username: true, role: true, level: true, xp: true },
		});
		await createSession(user.id, request, reply, { rememberMe: input.rememberMe });
		reply.code(201).send(user);
	});

	app.post("/auth/login", { config: { rateLimit: { max: 10, timeWindow: "10 minutes" } } }, async (request, reply) => {
		const input = z
			.object({
				identifier: z.string().trim().min(3).max(255),
				password: z.string().min(1).max(128),
				rememberMe: z.boolean().optional().default(false),
				captchaId: z.string().uuid().optional(),
				captchaAnswer: z.string().trim().min(1).max(20).optional(),
				website: z.string().max(0).optional().default(""),
			})
			.parse(request.body);
		await verifyHuman(input, "login");
		const normalized = input.identifier.toLocaleLowerCase("fr-FR");
		const user = await prisma.user.findFirst({ where: { OR: [{ email: normalized }, { username: input.identifier }] } });
		if (!user || !(await verifyPassword(user.passwordHash, input.password)) || user.status !== "ACTIVE") {
			throw Object.assign(new Error("Invalid credentials"), { statusCode: 401 });
		}
		await createSession(user.id, request, reply, { rememberMe: input.rememberMe });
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
			select: {
				id: true,
				username: true,
				email: true,
				avatarUrl: true,
				role: true,
				level: true,
				xp: true,
				wins: true,
				losses: true,
				createdAt: true,
				wallet: { select: { balance: true } },
			},
		});
		return jsonSafe(user);
	});

	app.delete("/me", async (request, reply) => {
		const auth = await requireUser(request);
		const { password } = z.object({ password: z.string().min(1) }).parse(request.body);
		const current = await prisma.user.findUniqueOrThrow({ where: { id: auth.id }, select: { passwordHash: true } });
		if (!(await verifyPassword(current.passwordHash, password))) throw Object.assign(new Error("Mot de passe incorrect"), { statusCode: 403 });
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
			await tx.auditLog.create({
				data: {
					actorUserId: auth.id,
					action: "ACCOUNT_DELETE",
					targetType: "User",
					targetId: auth.id,
					reason: "User requested account deletion",
					metadata: { directIdentifiersRemoved: true },
				},
			});
		});
		await revokeCurrentSession(request, reply);
		return { ok: true };
	});
}
