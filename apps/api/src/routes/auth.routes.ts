import { createHash, randomUUID } from "node:crypto";
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from "@simplewebauthn/server";
import type { AuthenticationResponseJSON, RegistrationResponseJSON, AuthenticatorTransportFuture } from "@simplewebauthn/server";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { jsonSafe } from "../lib/json.js";
import { hashIp, hashToken, secureToken } from "../lib/security.js";
import { env, resolveWebOrigin } from "../lib/config.js";
import { redis } from "../lib/redis.js";
import { authenticatedRateLimitKey, RATE_LIMITS } from "../lib/rate-limit.js";
import { disconnectSessionSockets, disconnectUserSockets } from "../lib/realtime.js";
import { createSession, hashPassword, invalidateUserSessionCache, requireUser, revokeCurrentSession, rotateSession, verifyPassword } from "../services/auth.service.js";
import { createCaptchaChallenge, verifyCaptchaChallenge, type CaptchaPurpose } from "../services/captcha.service.js";
import { withRegistrationCapacity } from "../services/registration-guard.service.js";
import { sendPasswordResetEmail } from "../services/password-reset-mail.service.js";
import { consumePasswordResetToken } from "../services/password-reset.service.js";
import {
	buildOAuthAuthorizationUrl,
	fetchOAuthIdentity,
	oauthProviderEnabled,
	oauthProviderStatus,
	resolveOAuthUser,
	type OAuthIntent,
	type OAuthProvider,
} from "../services/oauth.service.js";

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

const challengeKey = (id: string) => `wikicard:passkey:${id}`;

function requestWebOrigin(request: FastifyRequest): string {
	if (request.headers.origin) return resolveWebOrigin(request.headers.origin);
	if (request.headers.referer) {
		try {
			return resolveWebOrigin(new URL(request.headers.referer).origin);
		} catch {}
	}
	return env.WEB_ORIGIN;
}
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

async function verifyHuman(input: { captchaId?: string | undefined; captchaAnswer?: string | undefined; website?: string | undefined }, purpose: CaptchaPurpose): Promise<void> {
	if (input.website) throw Object.assign(new Error("Requête invalide"), { statusCode: 400 });
	if (!input.captchaId || !input.captchaAnswer) throw Object.assign(new Error("Veuillez compléter la vérification anti-bot."), { statusCode: 400 });
	await verifyCaptchaChallenge({ id: input.captchaId, answer: input.captchaAnswer, purpose });
}

const oauthStateKey = (state: string) => `wikicard:oauth:${state}`;
const oauthProviderSchema = z.enum(["google", "discord"]);
const oauthIntentSchema = z.enum(["login", "register"]);

function oauthResultUrl(webOrigin: string, params: Record<string, string>): string {
	const url = new URL("/", webOrigin);
	for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
	return url.toString();
}

function oauthErrorCode(cause: unknown): string {
	if (cause instanceof Error && /^oauth_[a-z_]+$/.test(cause.message)) return cause.message;
	return "oauth_failed";
}

export async function authRoutes(app: FastifyInstance) {
	app.get("/auth/captcha", { config: { rateLimit: { max: 20, timeWindow: "10 minutes" } } }, async (request, reply) => {
		const { purpose } = z.object({ purpose: z.enum(["login", "register"]) }).parse(request.query);
		const challenge = await createCaptchaChallenge(purpose);
		reply.header("cache-control", "no-store, max-age=0");
		reply.header("x-robots-tag", "noindex, nofollow");
		return challenge;
	});

	app.get("/auth/providers", async (_request, reply) => {
		reply.header("cache-control", "no-store, max-age=0");
		return oauthProviderStatus();
	});

	app.get("/auth/oauth/:provider/start", { config: { rateLimit: { max: 20, timeWindow: "10 minutes" } } }, async (request, reply) => {
		const provider = oauthProviderSchema.parse((request.params as { provider: string }).provider) as OAuthProvider;
		const query = z
			.object({
				intent: oauthIntentSchema.optional().default("login"),
				rememberMe: z.enum(["0", "1"]).optional().default("0"),
				ageConfirmed: z.enum(["0", "1"]).optional().default("0"),
			})
			.parse(request.query);
		const webOrigin = requestWebOrigin(request);
		if (!oauthProviderEnabled(provider)) return reply.redirect(oauthResultUrl(webOrigin, { oauth_error: "provider_disabled", provider }));
		if (query.intent === "register" && query.ageConfirmed !== "1") {
			return reply.redirect(oauthResultUrl(webOrigin, { oauth_error: "oauth_age_required", provider }));
		}

		const state = secureToken(32);
		const codeVerifier = secureToken(48);
		const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
		await redis.setex(
			oauthStateKey(state),
			600,
			JSON.stringify({
				provider,
				intent: query.intent,
				rememberMe: query.rememberMe === "1",
				ageConfirmed: query.ageConfirmed === "1",
				codeVerifier,
				webOrigin,
			})
		);
		return reply.redirect(buildOAuthAuthorizationUrl(provider, state, codeChallenge, webOrigin));
	});

	app.get("/auth/oauth/:provider/callback", { config: { rateLimit: { max: 30, timeWindow: "10 minutes" } } }, async (request, reply) => {
		const provider = oauthProviderSchema.parse((request.params as { provider: string }).provider) as OAuthProvider;
		const query = z
			.object({
				code: z.string().min(1).optional(),
				state: z.string().min(10).optional(),
				error: z.string().optional(),
			})
			.parse(request.query);

		const callbackWebOrigin = requestWebOrigin(request);
		if (!query.state) return reply.redirect(oauthResultUrl(callbackWebOrigin, { oauth_error: "oauth_invalid_state", provider }));

		const rawState = await redis.getdel(oauthStateKey(query.state));
		if (!rawState) return reply.redirect(oauthResultUrl(callbackWebOrigin, { oauth_error: "oauth_invalid_state", provider }));

		let resultWebOrigin = callbackWebOrigin;
		let flow: {
			provider: OAuthProvider;
			intent: OAuthIntent;
			rememberMe: boolean;
			ageConfirmed: boolean;
			codeVerifier: string;
			webOrigin?: string;
		};
		try {
			flow = JSON.parse(rawState) as typeof flow;
			resultWebOrigin = resolveWebOrigin(flow.webOrigin);
		} catch {
			return reply.redirect(oauthResultUrl(resultWebOrigin, { oauth_error: "oauth_invalid_state", provider }));
		}

		if (query.error) return reply.redirect(oauthResultUrl(resultWebOrigin, { oauth_error: "oauth_cancelled", provider }));
		if (!query.code || flow.provider !== provider) {
			return reply.redirect(oauthResultUrl(resultWebOrigin, { oauth_error: "oauth_invalid_state", provider }));
		}

		try {
			const identity = await fetchOAuthIdentity(provider, query.code, flow.codeVerifier, resultWebOrigin);
			const user = await resolveOAuthUser(identity, flow.intent, flow.ageConfirmed, hashIp(request.ip));
			await createSession(user.id, request, reply, { rememberMe: flow.rememberMe });
			return reply.redirect(new URL("/play", resultWebOrigin).toString());
		} catch (cause) {
			request.log.warn({ err: cause, provider }, "oauth authentication failed");
			return reply.redirect(oauthResultUrl(resultWebOrigin, { oauth_error: oauthErrorCode(cause), provider }));
		}
	});
	app.patch("/me/username", { config: { rateLimit: RATE_LIMITS.profileWrite } }, async (request) => {
		const auth = await requireUser(request);
		const { username } = z.object({ username: credentials.shape.username }).parse(request.body);
		const existing = await prisma.user.findFirst({
			where: { username: { equals: username, mode: "insensitive" } },
			select: { id: true },
		});
		if (existing && existing.id !== auth.id) throw Object.assign(new Error("Ce pseudo est déjà utilisé"), { statusCode: 409 });
		const updated = await prisma.user.update({ where: { id: auth.id }, data: { username }, select: { username: true } });
		await invalidateUserSessionCache(auth.id);
		return updated;
	});

	app.patch("/me/privacy", { config: { rateLimit: RATE_LIMITS.profileWrite } }, async (request) => {
		const auth = await requireUser(request);
		const input = z
			.object({
				publicAvatarVisible: z.boolean().optional(),
				adminLeaderboardVisible: z.boolean().optional(),
			})
			.refine((value) => value.publicAvatarVisible !== undefined || value.adminLeaderboardVisible !== undefined, {
				message: "Aucune préférence à modifier",
			})
			.parse(request.body);
		if (input.adminLeaderboardVisible !== undefined && auth.role !== "ADMIN") {
			throw Object.assign(new Error("Cette préférence est réservée aux administrateurs"), { statusCode: 403 });
		}
		return prisma.user.update({
			where: { id: auth.id },
			data: {
				...(input.publicAvatarVisible !== undefined ? { publicAvatarVisible: input.publicAvatarVisible } : {}),
				...(auth.role === "ADMIN" && input.adminLeaderboardVisible !== undefined ? { adminLeaderboardVisible: input.adminLeaderboardVisible } : {}),
			},
			select: { publicAvatarVisible: true, adminLeaderboardVisible: true },
		});
	});

	app.patch("/me/password", { config: { rateLimit: { max: 5, timeWindow: "10 minutes", groupId: "account-sensitive", keyGenerator: authenticatedRateLimitKey } } }, async (request) => {
		const auth = await requireUser(request);
		const { currentPassword, newPassword } = z.object({ currentPassword: z.string().optional().default(""), newPassword: credentials.shape.password }).parse(request.body);
		const user = await prisma.user.findUniqueOrThrow({ where: { id: auth.id }, select: { passwordHash: true, passwordEnabled: true } });
		if (user.passwordEnabled && !(await verifyPassword(user.passwordHash, currentPassword))) {
			throw Object.assign(new Error("Mot de passe actuel incorrect"), { statusCode: 403 });
		}
		const currentAccessHash = hashToken(request.cookies[env.SESSION_COOKIE_NAME] ?? "");
		const revokedSessions = await prisma.session.findMany({
			where: { userId: auth.id, revokedAt: null, accessTokenHash: { not: currentAccessHash } },
			select: { id: true },
		});
		await prisma.$transaction([
			prisma.user.update({ where: { id: auth.id }, data: { passwordHash: await hashPassword(newPassword), passwordEnabled: true } }),
			prisma.session.updateMany({
				where: { userId: auth.id, revokedAt: null, accessTokenHash: { not: hashToken(request.cookies[env.SESSION_COOKIE_NAME] ?? "") } },
				data: { revokedAt: new Date() },
			}),
		]);
		await invalidateUserSessionCache(auth.id);
		disconnectSessionSockets(revokedSessions.map((session) => session.id));
		return { ok: true };
	});

	app.get("/me/passkeys", async (request) => {
		const auth = await requireUser(request);
		return prisma.passkey.findMany({ where: { userId: auth.id }, select: { id: true, createdAt: true, lastUsedAt: true }, orderBy: { createdAt: "desc" } });
	});

	app.post("/me/passkeys/options", { config: { rateLimit: { max: 5, timeWindow: "10 minutes", groupId: "account-sensitive", keyGenerator: authenticatedRateLimitKey } } }, async (request) => {
		const auth = await requireUser(request);
		const { password } = z.object({ password: z.string().optional().default("") }).parse(request.body);
		const user = await prisma.user.findUniqueOrThrow({ where: { id: auth.id } });
		if (user.passwordEnabled && !(await verifyPassword(user.passwordHash, password))) {
			throw Object.assign(new Error("Mot de passe incorrect"), { statusCode: 403 });
		}
		const existing = await prisma.passkey.findMany({ where: { userId: auth.id }, select: { id: true, transports: true } });
		const webOrigin = requestWebOrigin(request);
		const rpID = new URL(webOrigin).hostname;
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
		await redis.setex(challengeKey(flowId), 300, JSON.stringify({ challenge: options.challenge, userId: auth.id, kind: "register", webOrigin, rpID }));
		return { flowId, options };
	});

	app.post("/me/passkeys/verify", { config: { rateLimit: { max: 10, timeWindow: "10 minutes", groupId: "account-sensitive", keyGenerator: authenticatedRateLimitKey } } }, async (request, reply) => {
		const auth = await requireUser(request);
		const { flowId, response } = z.object({ flowId: z.string().uuid(), response: passkeyResponse<RegistrationResponseJSON>() }).parse(request.body);
		const raw = await redis.getdel(challengeKey(flowId));
		if (!raw) throw invalidPasskey();
		const flow = JSON.parse(raw) as { challenge: string; userId: string; kind: string; webOrigin?: string; rpID?: string };
		if (flow.kind !== "register" || flow.userId !== auth.id) throw invalidPasskey();
		const webOrigin = resolveWebOrigin(flow.webOrigin);
		const rpID = flow.rpID ?? new URL(webOrigin).hostname;
		const result = await verifyRegistrationResponse({
			response,
			expectedChallenge: flow.challenge,
			expectedOrigin: webOrigin,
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

	app.post("/auth/passkey/options", { config: { rateLimit: { max: 10, timeWindow: "10 minutes" } } }, async (request) => {
		const webOrigin = requestWebOrigin(request);
		const rpID = new URL(webOrigin).hostname;
		const options = await generateAuthenticationOptions({ rpID, userVerification: "required" });
		const flowId = randomUUID();
		await redis.setex(challengeKey(flowId), 300, JSON.stringify({ challenge: options.challenge, kind: "login", webOrigin, rpID }));
		return { flowId, options };
	});

	app.post("/auth/passkey/verify", { config: { rateLimit: { max: 10, timeWindow: "10 minutes" } } }, async (request, reply) => {
		const { flowId, response, rememberMe } = z
			.object({ flowId: z.string().uuid(), response: passkeyResponse<AuthenticationResponseJSON>(), rememberMe: z.boolean().optional().default(false) })
			.parse(request.body);
		const raw = await redis.getdel(challengeKey(flowId));
		if (!raw) throw invalidPasskey();
		const flow = JSON.parse(raw) as { challenge: string; kind: string; webOrigin?: string; rpID?: string };
		if (flow.kind !== "login") throw invalidPasskey();
		const webOrigin = resolveWebOrigin(flow.webOrigin);
		const rpID = flow.rpID ?? new URL(webOrigin).hostname;
		const key = await prisma.passkey.findUnique({ where: { id: response.id }, include: { user: { select: { id: true, username: true, status: true } } } });
		if (!key || key.user.status !== "ACTIVE") throw invalidPasskey();
		const result = await verifyAuthenticationResponse({
			response,
			expectedChallenge: flow.challenge,
			expectedOrigin: webOrigin,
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
		if (!input.ageConfirmed) throw Object.assign(new Error("Vous devez confirmer avoir au moins 18 ans."), { statusCode: 400 });
		const existingUsername = await prisma.user.findFirst({
			where: { username: { equals: input.username, mode: "insensitive" } },
			select: { id: true },
		});
		if (existingUsername) throw Object.assign(new Error("Ce pseudo est déjà utilisé"), { statusCode: 409 });
		const registrationIpHash = hashIp(request.ip);
		const id = randomUUID();
		const passwordHash = await hashPassword(input.password);
		const user = await withRegistrationCapacity(registrationIpHash, () =>
			prisma.user.create({
				data: {
					id,
					email: input.email.toLocaleLowerCase("fr-FR"),
					username: input.username,
					passwordHash,
					registrationIpHash,
					wallet: {
						create: {
							balance: 0,
							entries: {
								create: {
									amount: 0,
									balanceBefore: 0n,
									balanceAfter: 0n,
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
			})
		);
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
		const user = await prisma.user.findFirst({
			where: {
				OR: [{ email: normalized }, { username: { equals: input.identifier, mode: "insensitive" } }],
			},
		});
		if (!user || !user.passwordEnabled || !(await verifyPassword(user.passwordHash, input.password)) || user.status !== "ACTIVE") {
			throw Object.assign(new Error("Invalid credentials"), { statusCode: 401 });
		}
		await createSession(user.id, request, reply, { rememberMe: input.rememberMe });
		return { id: user.id, username: user.username, role: user.role };
	});

	app.post("/auth/refresh", { config: { rateLimit: RATE_LIMITS.sessionRefresh } }, async (request, reply) => {
		await rotateSession(request, reply);
		return { ok: true };
	});

	app.post("/auth/logout", { config: { rateLimit: RATE_LIMITS.profileWrite } }, async (request, reply) => {
		await revokeCurrentSession(request, reply);
		return { ok: true };
	});

	app.post("/auth/request-password-reset", { config: { rateLimit: { max: 5, timeWindow: "1 hour" } } }, async (request) => {
		const { email } = z.object({ email: z.string().trim().email().max(255) }).parse(request.body);
		const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() }, select: { id: true, email: true, username: true, status: true } });
		if (user && user.status === "ACTIVE") {
			let tokenId: string | undefined;
			try {
				const raw = secureToken(32);
				const token = await prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + 30 * 60_000) } });
				tokenId = token.id;
				await sendPasswordResetEmail({ email: user.email, username: user.username, token: raw });
			} catch {
				if (tokenId) await prisma.passwordResetToken.deleteMany({ where: { id: tokenId } }).catch(() => undefined);
				request.log.error("password reset email delivery failed");
			}
		}
		return { ok: true, message: "Si ce compte existe, un lien de réinitialisation sera envoyé." };
	});

	app.post("/auth/reset-password", { config: { rateLimit: { max: 10, timeWindow: "1 hour" } } }, async (request) => {
		const input = z.object({ token: z.string().min(20), password: z.string().min(10).max(128) }).parse(request.body);
		const userId = await consumePasswordResetToken(input.token, input.password);
		await invalidateUserSessionCache(userId);
		disconnectUserSockets(userId);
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
				publicAvatarVisible: true,
				adminLeaderboardVisible: true,
				passwordEnabled: true,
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

	app.delete("/me", { config: { rateLimit: { max: 3, timeWindow: "1 hour", groupId: "account-delete", keyGenerator: authenticatedRateLimitKey } } }, async (request, reply) => {
		const auth = await requireUser(request);
		const { password } = z.object({ password: z.string().optional().default("") }).parse(request.body);
		const current = await prisma.user.findUniqueOrThrow({ where: { id: auth.id }, select: { passwordHash: true, passwordEnabled: true } });
		if (current.passwordEnabled && !(await verifyPassword(current.passwordHash, password))) {
			throw Object.assign(new Error("Mot de passe incorrect"), { statusCode: 403 });
		}
		await invalidateUserSessionCache(auth.id);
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
					passwordEnabled: false,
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
		disconnectUserSockets(auth.id);
		await revokeCurrentSession(request, reply);
		return { ok: true };
	});
}
