import { randomUUID } from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { redis } from "../lib/redis.js";

export const LIBRARY_SUMMARY_TTL_SECONDS = 7 * 24 * 60 * 60;
export const LIBRARY_PAGE_TTL_SECONDS = 30 * 60;
export const LIBRARY_PAGE_CACHE_MAX_PAGE = 12;
export const LIBRARY_PAGE_CACHE_LIMITS = [24, 40] as const;

const CACHE_PREFIX = "wikicard:catalog:v1";
const CACHE_VERSION_KEY = `${CACHE_PREFIX}:version`;
const CACHE_LOCK_TTL_SECONDS = 15;
const CACHE_WAIT_MS = 5_000;
const CACHE_POLL_MS = 100;
const CACHE_POLL_MAX_MS = 600;
const inFlightLoads = new Map<string, Promise<unknown>>();

export const LIBRARY_RARITIES = ["BASIC", "COMMON", "ULTRA_COMMON", "RARE", "ULTRA_RARE", "LEGENDARY", "MYTHIC"] as const;
export type LibraryRarity = (typeof LIBRARY_RARITIES)[number];

export interface LibrarySummary {
	total: number;
	byRarity: Record<LibraryRarity, number>;
}

function sleep(ms: number) {
	return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

async function cacheVersion(): Promise<string> {
	return (await redis.get(CACHE_VERSION_KEY).catch(() => null)) ?? "0";
}

async function readCache<T>(key: string): Promise<T | null> {
	const raw = await redis.get(key).catch(() => null);
	if (!raw) return null;
	try {
		return JSON.parse(raw) as T;
	} catch {
		await redis.del(key).catch(() => undefined);
		return null;
	}
}

async function releaseLock(lockKey: string, token: string): Promise<void> {
	await redis
		.eval(
			'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end',
			1,
			lockKey,
			token,
		)
		.catch(() => undefined);
}

async function loadAfterCacheMiss<T>(key: string, ttlSeconds: number, loader: () => Promise<T>): Promise<T> {
	const lockKey = `${key}:lock`;
	const token = randomUUID();
	const lock = await redis.set(lockKey, token, "EX", CACHE_LOCK_TTL_SECONDS, "NX").catch(() => "__REDIS_ERROR__");

	if (lock === "__REDIS_ERROR__") return loader();

	if (lock === "OK") {
		try {
			const value = await loader();
			await redis.set(key, JSON.stringify(value), "EX", ttlSeconds).catch(() => undefined);
			return value;
		} finally {
			await releaseLock(lockKey, token);
		}
	}

	const deadline = Date.now() + CACHE_WAIT_MS;
	let pollMs = CACHE_POLL_MS;
	while (Date.now() < deadline) {
		await sleep(pollMs);
		const warmed = await readCache<T>(key);
		if (warmed !== null) return warmed;
		pollMs = Math.min(CACHE_POLL_MAX_MS, Math.ceil(pollMs * 1.6));
	}

	// The cache is an accelerator, never an availability dependency. If the
	// process holding the lock is unusually slow, serve from PostgreSQL.
	return loader();
}

async function readOrLoad<T>(key: string, ttlSeconds: number, loader: () => Promise<T>): Promise<T> {
	const cached = await readCache<T>(key);
	if (cached !== null) return cached;
	return loadAfterCacheMiss(key, ttlSeconds, loader);
}

async function getOrLoad<T>(key: string, ttlSeconds: number, loader: () => Promise<T>): Promise<T> {
	// Collapse the whole cache lookup (including the first Redis GET) inside
	// each API process. A cold burst therefore produces one Redis lookup/lock
	// per process instead of one lookup per request.
	const existing = inFlightLoads.get(key) as Promise<T> | undefined;
	if (existing) return existing;

	const pending = readOrLoad(key, ttlSeconds, loader);
	inFlightLoads.set(key, pending);
	try {
		return await pending;
	} finally {
		if (inFlightLoads.get(key) === pending) inFlightLoads.delete(key);
	}
}

export async function getLibrarySummary(): Promise<LibrarySummary> {
	const version = await cacheVersion();
	return getOrLoad(`${CACHE_PREFIX}:summary:${version}`, LIBRARY_SUMMARY_TTL_SECONDS, async () => {
		const rows = await prisma.cardDefinition.groupBy({
			by: ["rarity"],
			where: { active: true },
			_count: { _all: true },
		});
		const byRarity = Object.fromEntries(LIBRARY_RARITIES.map((rarity) => [rarity, 0])) as Record<LibraryRarity, number>;
		let total = 0;
		for (const row of rows) {
			const count = row._count._all;
			byRarity[row.rarity] = count;
			total += count;
		}
		return { total, byRarity };
	});
}

export function libraryPageCacheSegment(input: {
	rarity?: LibraryRarity;
	sort: "rarity" | "attack" | "defense" | "value" | "name";
	page: number;
	limit: number;
	admin: boolean;
	q?: string;
	category?: string;
	minAttack?: number;
	minDefense?: number;
	owned?: "true" | "false";
}): string | null {
	if (
		input.owned ||
		input.q ||
		input.category ||
		input.minAttack !== undefined ||
		input.minDefense !== undefined ||
		input.page > LIBRARY_PAGE_CACHE_MAX_PAGE ||
		!LIBRARY_PAGE_CACHE_LIMITS.includes(input.limit as (typeof LIBRARY_PAGE_CACHE_LIMITS)[number])
	) {
		return null;
	}

	return [
		input.admin ? "admin" : "player",
		input.rarity ?? "ALL",
		input.sort,
		`p${input.page}`,
		`l${input.limit}`,
	].join(":");
}

export async function getCachedLibraryPage<T>(segment: string | null, loader: () => Promise<T>): Promise<T> {
	if (!segment) return loader();
	const version = await cacheVersion();
	return getOrLoad(`${CACHE_PREFIX}:page:${version}:${segment}`, LIBRARY_PAGE_TTL_SECONDS, loader);
}

export async function invalidateLibraryCache(): Promise<void> {
	await redis.incr(CACHE_VERSION_KEY).catch(() => undefined);
}
