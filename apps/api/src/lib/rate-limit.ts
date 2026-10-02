import { createHash } from "node:crypto";
import type { FastifyRequest } from "fastify";
import { env } from "./config.js";
import { redis } from "./redis.js";

const ONE_MINUTE_MS = 60_000;

function stableHash(value: string) {
	return createHash("sha256").update(value).digest("base64url");
}

export function authenticatedRateLimitKey(request: FastifyRequest) {
	const session = request.cookies?.[env.SESSION_COOKIE_NAME];
	return session ? `session:${stableHash(session)}` : `ip:${request.ip}`;
}

export function refreshRateLimitKey(request: FastifyRequest) {
	const refresh = request.cookies?.[env.REFRESH_COOKIE_NAME];
	return refresh ? `refresh:${stableHash(refresh)}` : `ip:${request.ip}`;
}

export const RATE_LIMITS = {
	heavyRead: {
		max: 240,
		timeWindow: "1 minute",
		groupId: "authenticated-heavy-read",
		keyGenerator: authenticatedRateLimitKey,
	},
	profileWrite: {
		max: 30,
		timeWindow: "1 minute",
		groupId: "profile-write",
		keyGenerator: authenticatedRateLimitKey,
	},
	sessionRefresh: {
		max: 60,
		timeWindow: "1 minute",
		groupId: "session-refresh",
		keyGenerator: refreshRateLimitKey,
	},
	collectionExport: {
		max: 30,
		timeWindow: "1 minute",
		groupId: "collection-export",
		keyGenerator: authenticatedRateLimitKey,
	},
	collectionImport: {
		max: 20,
		timeWindow: "1 minute",
		groupId: "collection-import",
		keyGenerator: authenticatedRateLimitKey,
	},
	deckWrite: {
		max: 90,
		timeWindow: "1 minute",
		groupId: "deck-write",
		keyGenerator: authenticatedRateLimitKey,
	},
	guildWrite: {
		max: 60,
		timeWindow: "1 minute",
		groupId: "guild-write",
		keyGenerator: authenticatedRateLimitKey,
	},
	socialWrite: {
		max: 60,
		timeWindow: "1 minute",
		groupId: "social-write",
		keyGenerator: authenticatedRateLimitKey,
	},
	tradeWrite: {
		max: 30,
		timeWindow: "1 minute",
		groupId: "trade-write",
		keyGenerator: authenticatedRateLimitKey,
	},
	packOpen: {
		max: 90,
		timeWindow: "1 minute",
		groupId: "pack-open",
		keyGenerator: authenticatedRateLimitKey,
	},
	marketWrite: {
		max: 60,
		timeWindow: "1 minute",
		groupId: "market-write",
		keyGenerator: authenticatedRateLimitKey,
	},
	marketBid: {
		max: 120,
		timeWindow: "1 minute",
		groupId: "market-bid",
		keyGenerator: authenticatedRateLimitKey,
	},
	economyWrite: {
		max: 60,
		timeWindow: "1 minute",
		groupId: "economy-write",
		keyGenerator: authenticatedRateLimitKey,
	},
	battleControl: {
		max: 60,
		timeWindow: "1 minute",
		groupId: "battle-control",
		keyGenerator: authenticatedRateLimitKey,
	},
	battleAction: {
		max: 60,
		timeWindow: "1 minute",
		groupId: "battle-action",
		keyGenerator: authenticatedRateLimitKey,
	},
	questClaim: {
		max: 30,
		timeWindow: "1 minute",
		groupId: "quest-claim",
		keyGenerator: authenticatedRateLimitKey,
	},
	pushWrite: {
		max: 30,
		timeWindow: "1 minute",
		groupId: "push-write",
		keyGenerator: authenticatedRateLimitKey,
	},
	notificationWrite: {
		max: 120,
		timeWindow: "1 minute",
		groupId: "notification-write",
		keyGenerator: authenticatedRateLimitKey,
	},
	collectionAuthorization: {
		max: 60,
		timeWindow: "1 minute",
		groupId: "collection-authorization",
		keyGenerator: authenticatedRateLimitKey,
	},
} as const;

type ManualRateLimitOptions = {
	scope: string;
	key: string;
	max: number;
	cost?: number;
	windowMs?: number;
};

const FIXED_WINDOW_SCRIPT = `
local current = redis.call("INCRBY", KEYS[1], ARGV[1])
if current == tonumber(ARGV[1]) then
	redis.call("PEXPIRE", KEYS[1], ARGV[2])
end
local ttl = redis.call("PTTL", KEYS[1])
return {current, ttl}
`;

export async function enforceRedisRateLimit({
	scope,
	key,
	max,
	cost = 1,
	windowMs = ONE_MINUTE_MS,
}: ManualRateLimitOptions) {
	const bucket = Math.floor(Date.now() / windowMs);
	const redisKey = `wikicard:ratelimit:manual:${scope}:${stableHash(key)}:${bucket}`;
	const result = await redis.eval(FIXED_WINDOW_SCRIPT, 1, redisKey, String(cost), String(windowMs));
	if (!Array.isArray(result) || result.length < 2) {
		throw new Error("Unexpected Redis rate-limit response");
	}
	const current = Number(result[0]);
	const ttlMs = Math.max(1, Number(result[1]));

	if (current > max) {
		const error = Object.assign(new Error("Trop de requêtes. Réessayez plus tard."), {
			statusCode: 429,
			retryAfterSeconds: Math.max(1, Math.ceil(ttlMs / 1000)),
		});
		throw error;
	}

	return { remaining: Math.max(0, max - current), ttlMs };
}

export type ProtocolPartnerOperation = "token" | "current";

const PROTOCOL_PARTNER_LIMITS: Record<
	ProtocolPartnerOperation,
	{ standard: number; certified: number; cost: number }
> = {
	token: { standard: 600, certified: 6_000, cost: 1 },
	current: { standard: 600, certified: 3_000, cost: 5 },
};

export function isCertifiedProtocolPartner(partnerId: string) {
	const normalized = partnerId.replace(/\/+$/, "");
	return env.COLLECTION_CERTIFIED_PARTNERS.includes(normalized);
}

export function protocolPartnerRateLimitPolicyForTier(certified: boolean, operation: ProtocolPartnerOperation) {
	const profile = PROTOCOL_PARTNER_LIMITS[operation];
	return {
		certified,
		max: certified ? profile.certified : profile.standard,
		cost: profile.cost,
	};
}

export function protocolPartnerRateLimitPolicy(partnerId: string, operation: ProtocolPartnerOperation) {
	return protocolPartnerRateLimitPolicyForTier(isCertifiedProtocolPartner(partnerId), operation);
}

export async function enforceProtocolPartnerRateLimit(partnerId: string, operation: ProtocolPartnerOperation) {
	const normalized = partnerId.replace(/\/+$/, "");
	const policy = protocolPartnerRateLimitPolicy(normalized, operation);
	await enforceRedisRateLimit({
		scope: `collection-protocol:${operation}`,
		key: normalized,
		max: policy.max,
		cost: policy.cost,
	});
	return policy;
}

export async function enforceRealtimeRateLimit(userId: string, scope: "battle-action" | "battle-join" | "market-join") {
	const max = scope === "battle-action" ? 60 : 30;
	return enforceRedisRateLimit({
		scope: `realtime:${scope}`,
		key: userId,
		max,
	});
}

export async function enforceAdminMutationRateLimit(request: FastifyRequest) {
	if (!request.url.startsWith("/admin/")) return;
	if (!["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) return;
	await enforceRedisRateLimit({
		scope: "admin-write",
		key: authenticatedRateLimitKey(request),
		max: 60,
	});
}
