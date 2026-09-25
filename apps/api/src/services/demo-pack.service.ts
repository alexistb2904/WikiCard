import { randomInt, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { redis } from "../lib/redis.js";
import { playableCardWhere } from "./pack.service.js";

const DEMO_CARD_COUNT = 5;
const HOUR_MS = 60 * 60 * 1000;
const CACHE_TTL_SECONDS = 2 * 60 * 60;
const LOCK_TTL_SECONDS = 10;
const CACHE_PREFIX = "wikicard:public:demo-pack:v2";

const demoCardSchema = z.object({
	rarity: z.literal("MYTHIC"),
	title: z.string().min(1).max(500),
	imageUrl: z.string().url().nullable(),
	attack: z.number().int().nonnegative(),
	defense: z.number().int().nonnegative(),
	power: z.number().int().nonnegative(),
});

const demoPackSchema = z.object({
	generatedAt: z.string().datetime(),
	refreshesAt: z.string().datetime(),
	cards: z.array(demoCardSchema).length(DEMO_CARD_COUNT),
});

export type PublicDemoPack = z.infer<typeof demoPackSchema>;

const cardSelect = {
	rarity: true,
	attack: true,
	defense: true,
	power: true,
	imageOverrideUrl: true,
	article: {
		select: {
			title: true,
			imageUrl: true,
		},
	},
} satisfies Prisma.CardDefinitionSelect;

type SelectedCard = Prisma.CardDefinitionGetPayload<{ select: typeof cardSelect }>;

function bucketFor(timestamp: number): number {
	return Math.floor(timestamp / HOUR_MS);
}

function cacheKey(bucket: number): string {
	return `${CACHE_PREFIX}:${bucket}`;
}

function lockKey(bucket: number): string {
	return `${CACHE_PREFIX}:lock:${bucket}`;
}

async function readCached(key: string): Promise<PublicDemoPack | null> {
	const raw = await redis.get(key);
	if (!raw) return null;
	try {
		const parsed = demoPackSchema.safeParse(JSON.parse(raw));
		if (parsed.success) return parsed.data;
	} catch {}
	await redis.del(key);
	return null;
}

function randomSelectionKey(): number {
	return randomInt(0, 1_000_000) / 1_000_000;
}

function publicImageUrl(value: string | null): string | null {
	if (!value) return null;
	try {
		const parsed = new URL(value);
		return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
	} catch {
		return null;
	}
}

async function selectMythicCards(): Promise<SelectedCard[]> {
	const target = randomSelectionKey();
	const where: Prisma.CardDefinitionWhereInput = {
		...playableCardWhere(),
		rarity: "MYTHIC",
		active: true,
	};

	const first = await prisma.cardDefinition.findMany({
		where: { ...where, selectionKey: { gte: target } },
		orderBy: { selectionKey: "asc" },
		take: DEMO_CARD_COUNT,
		select: cardSelect,
	});

	if (first.length === DEMO_CARD_COUNT) return first;

	const wrapped = await prisma.cardDefinition.findMany({
		where: { ...where, selectionKey: { lt: target } },
		orderBy: { selectionKey: "asc" },
		take: DEMO_CARD_COUNT - first.length,
		select: cardSelect,
	});

	const cards = [...first, ...wrapped];
	if (cards.length !== DEMO_CARD_COUNT) {
		throw Object.assign(new Error("Demo pack is temporarily unavailable"), { statusCode: 503 });
	}
	return cards;
}

function toPublicPayload(cards: SelectedCard[], now: number, bucket: number): PublicDemoPack {
	return {
		generatedAt: new Date(now).toISOString(),
		refreshesAt: new Date((bucket + 1) * HOUR_MS).toISOString(),
		cards: cards.map((card) => ({
			rarity: "MYTHIC" as const,
			title: card.article.title,
			imageUrl: publicImageUrl(card.imageOverrideUrl ?? card.article.imageUrl),
			attack: card.attack,
			defense: card.defense,
			power: card.power,
		})),
	};
}

async function releaseLock(key: string, token: string): Promise<void> {
	await redis.eval('if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end', 1, key, token);
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function getPublicDemoPack(now = Date.now()): Promise<PublicDemoPack> {
	const bucket = bucketFor(now);
	const key = cacheKey(bucket);
	const cached = await readCached(key);
	if (cached) return cached;

	const guardKey = lockKey(bucket);
	const token = randomUUID();
	const lock = await redis.set(guardKey, token, "EX", LOCK_TTL_SECONDS, "NX");

	if (lock === "OK") {
		try {
			const raced = await readCached(key);
			if (raced) return raced;

			const cards = await selectMythicCards();
			const payload = toPublicPayload(cards, now, bucket);
			await redis.set(key, JSON.stringify(payload), "EX", CACHE_TTL_SECONDS);
			return payload;
		} finally {
			await releaseLock(guardKey, token).catch(() => undefined);
		}
	}

	for (let attempt = 0; attempt < 8; attempt += 1) {
		await sleep(50 + attempt * 25);
		const filled = await readCached(key);
		if (filled) return filled;
	}

	throw Object.assign(new Error("Demo pack is temporarily unavailable"), { statusCode: 503 });
}

export async function resetPublicDemoPack(now = Date.now()): Promise<PublicDemoPack> {
	const bucket = bucketFor(now);
	const key = cacheKey(bucket);
	const guardKey = lockKey(bucket);
	const previous = await readCached(key);
	const previousSignature =
		previous?.cards
			.map((card) => card.title)
			.sort()
			.join("\n") ?? null;

	for (let attempt = 0; attempt < 8; attempt += 1) {
		const token = randomUUID();
		const lock = await redis.set(guardKey, token, "EX", LOCK_TTL_SECONDS, "NX");
		if (lock !== "OK") {
			await sleep(50 + attempt * 25);
			continue;
		}

		try {
			let cards = await selectMythicCards();
			for (
				let reroll = 0;
				reroll < 4 &&
				previousSignature &&
				cards
					.map((card) => card.article.title)
					.sort()
					.join("\n") === previousSignature;
				reroll += 1
			) {
				cards = await selectMythicCards();
			}
			const payload = toPublicPayload(cards, now, bucket);
			await redis.set(key, JSON.stringify(payload), "EX", CACHE_TTL_SECONDS);
			return payload;
		} finally {
			await releaseLock(guardKey, token).catch(() => undefined);
		}
	}

	throw Object.assign(new Error("Demo pack reset is temporarily unavailable"), { statusCode: 503 });
}
