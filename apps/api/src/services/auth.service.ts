import argon2 from "argon2";
import type { FastifyReply, FastifyRequest } from "fastify";
import { env, isProduction } from "../lib/config.js";
import { prisma } from "../lib/prisma.js";
import { redis } from "../lib/redis.js";
import { disconnectSessionSockets } from "../lib/realtime.js";
import { hashIp, hashToken, secureToken } from "../lib/security.js";

const cookieBase = {
	httpOnly: true,
	secure: isProduction,
	sameSite: "lax" as const,
	path: "/",
};

const SESSION_CACHE_PREFIX = "wikicard:session:";
const SESSION_CACHE_TTL_SECONDS = 120;
const LAST_SEEN_THROTTLE_SECONDS = 300;

export type AuthenticatedUser = { id: string; role: "USER" | "VIP" | "ADMIN"; username: string };

type CachedSession = {
	sessionId: string;
	user: AuthenticatedUser;
	expiresAt: number;
	refreshExpiresAt: number;
};

function sessionCacheKey(accessTokenHash: string) {
	return `${SESSION_CACHE_PREFIX}${accessTokenHash}`;
}

export async function invalidateUserSessionCache(userId: string) {
	const sessions = await prisma.session.findMany({
		where: { userId },
		select: { id: true, accessTokenHash: true },
	});
	if (!sessions.length) return;
	const keys = sessions.flatMap((session) => [sessionCacheKey(session.accessTokenHash), `wikicard:session:last-seen:${session.id}`]);
	await redis.del(...keys).catch(() => undefined);
}

async function cacheSession(accessTokenHash: string, session: CachedSession) {
	const remainingSeconds = Math.floor((Math.min(session.expiresAt, session.refreshExpiresAt) - Date.now()) / 1000);
	if (remainingSeconds <= 0) return;
	await redis
		.set(sessionCacheKey(accessTokenHash), JSON.stringify(session), "EX", Math.min(SESSION_CACHE_TTL_SECONDS, remainingSeconds))
		.catch(() => undefined);
}

async function touchSessionLastSeen(sessionId: string) {
	const key = `wikicard:session:last-seen:${sessionId}`;
	const claimed = await redis.set(key, "1", "EX", LAST_SEEN_THROTTLE_SECONDS, "NX").catch(() => null);
	if (claimed !== "OK") return;
	void prisma.session.update({ where: { id: sessionId }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
}

export async function authenticateAccessToken(rawToken: string): Promise<{ sessionId: string; user: AuthenticatedUser; expiresAt: number; refreshExpiresAt: number }> {
	const accessTokenHash = hashToken(rawToken);
	const cachedRaw = await redis.get(sessionCacheKey(accessTokenHash)).catch(() => null);
	if (cachedRaw) {
		try {
			const cached = JSON.parse(cachedRaw) as CachedSession;
			if (
				cached.sessionId &&
				cached.user?.id &&
				cached.user.username &&
				["USER", "VIP", "ADMIN"].includes(cached.user.role) &&
				cached.expiresAt > Date.now() &&
				cached.refreshExpiresAt > Date.now()
			) {
				return { sessionId: cached.sessionId, user: cached.user, expiresAt: cached.expiresAt, refreshExpiresAt: cached.refreshExpiresAt };
			}
		} catch {
			void redis.del(sessionCacheKey(accessTokenHash)).catch(() => undefined);
		}
	}

	const session = await prisma.session.findUnique({
		where: { accessTokenHash },
		include: { user: { select: { id: true, role: true, username: true, status: true } } },
	});
	if (!session || session.revokedAt || session.expiresAt <= new Date() || session.refreshExpiresAt <= new Date() || session.user.status !== "ACTIVE") {
		throw Object.assign(new Error("Session expired"), { statusCode: 401 });
	}
	const cached: CachedSession = {
		sessionId: session.id,
		user: { id: session.user.id, role: session.user.role, username: session.user.username },
		expiresAt: session.expiresAt.getTime(),
		refreshExpiresAt: session.refreshExpiresAt.getTime(),
	};
	await cacheSession(accessTokenHash, cached);
	return { sessionId: session.id, user: cached.user, expiresAt: cached.expiresAt, refreshExpiresAt: cached.refreshExpiresAt };
}

export async function hashPassword(password: string): Promise<string> {
	return argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 3, parallelism: 1 });
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
	return argon2.verify(hash, password);
}

export async function createSession(userId: string, request: FastifyRequest, reply: FastifyReply, options: { rememberMe?: boolean; refreshExpiresAt?: Date } = {}): Promise<void> {
	const access = secureToken();
	const refresh = secureToken(48);
	const now = Date.now();
	const rememberMe = options.rememberMe ?? false;
	const totalSessionTtlSeconds = rememberMe ? env.REFRESH_TTL_SECONDS : env.STANDARD_SESSION_TTL_SECONDS;
	const refreshExpiresAt = options.refreshExpiresAt ?? new Date(now + totalSessionTtlSeconds * 1000);
	const remainingSeconds = Math.max(1, Math.floor((refreshExpiresAt.getTime() - now) / 1000));
	const accessSeconds = Math.max(1, Math.min(env.ACCESS_TTL_SECONDS, remainingSeconds));
	const expiresAt = new Date(now + accessSeconds * 1000);

	await prisma.session.create({
		data: {
			userId,
			accessTokenHash: hashToken(access),
			refreshTokenHash: hashToken(refresh),
			expiresAt,
			refreshExpiresAt,
			rememberMe,
			ipHash: hashIp(request.ip),
			userAgent: request.headers["user-agent"]?.slice(0, 500) ?? null,
		},
	});
	reply.setCookie(env.SESSION_COOKIE_NAME, access, { ...cookieBase, maxAge: accessSeconds });
	reply.setCookie(env.REFRESH_COOKIE_NAME, refresh, { ...cookieBase, maxAge: remainingSeconds });
}

export async function requireUser(request: FastifyRequest): Promise<AuthenticatedUser> {
	const token = request.cookies[env.SESSION_COOKIE_NAME];
	if (!token) throw Object.assign(new Error("Authentication required"), { statusCode: 401 });
	const authenticated = await authenticateAccessToken(token);
	void touchSessionLastSeen(authenticated.sessionId);
	return authenticated.user;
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
	const revoked = await prisma.session.updateMany({ where: { id: session.id, revokedAt: null, refreshExpiresAt: { gt: new Date() } }, data: { revokedAt: new Date() } });
	if (revoked.count !== 1) throw Object.assign(new Error("Refresh session expired"), { statusCode: 401 });
	void redis.del(sessionCacheKey(session.accessTokenHash)).catch(() => undefined);
	disconnectSessionSockets([session.id]);
	await createSession(session.userId, request, reply, { rememberMe: session.rememberMe, refreshExpiresAt: session.refreshExpiresAt });
	return { userId: session.userId };
}

export async function revokeCurrentSession(request: FastifyRequest, reply: FastifyReply): Promise<void> {
	const access = request.cookies[env.SESSION_COOKIE_NAME];
	const refresh = request.cookies[env.REFRESH_COOKIE_NAME];
	if (access || refresh)
		await prisma.session.updateMany({
			where: { revokedAt: null, OR: [...(access ? [{ accessTokenHash: hashToken(access) }] : []), ...(refresh ? [{ refreshTokenHash: hashToken(refresh) }] : [])] },
			data: { revokedAt: new Date() },
		});
	if (access) void redis.del(sessionCacheKey(hashToken(access))).catch(() => undefined);
	reply.clearCookie(env.SESSION_COOKIE_NAME, cookieBase);
	reply.clearCookie(env.REFRESH_COOKIE_NAME, cookieBase);
}
