import { randomBytes, randomUUID } from "node:crypto";
import { RARITY_RANK, RARITIES, SeededRandom, drawRarity, type PackDropRates, type Rarity } from "@wikicard/shared";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { redis } from "../lib/redis.js";
import { getRuntimeGameConfig } from "./config.service.js";
import { recordGameEvent, synchronizeCollectionQuests } from "./quest.service.js";
import { computeShopEffects, getShopCatalog, type ShopCatalog } from "./shop.service.js";

function bestRarity(rarities: Rarity[]): Rarity {
	return rarities.reduce((best, current) => (RARITY_RANK[current] > RARITY_RANK[best] ? current : best), "BASIC" as Rarity);
}

export function sortCardsByRarityAscending<T extends { rarity: Rarity }>(cards: T[]): T[] {
	return cards.slice().sort((a, b) => RARITY_RANK[a.rarity] - RARITY_RANK[b.rarity]);
}

export function playableCardWhere(): Prisma.CardDefinitionWhereInput {
	return {
		active: true,
		article: { description: { not: null }, extract: { not: null }, articleLength: { gte: 500 } },
		NOT: [{ article: { extract: "" } }, { article: { description: "" } }],
	};
}

export function computePackState(packCount: number, lastPackGenerationAt: Date, now: Date, max: number, perMinute: number) {
	if (packCount >= max) return { packCount: max, lastPackGenerationAt: now, nextPackAt: null as Date | null };
	const intervalMs = 60_000 / perMinute;
	const elapsed = Math.max(0, now.getTime() - lastPackGenerationAt.getTime());
	const generated = Math.floor(elapsed / intervalMs);
	const nextCount = Math.min(max, packCount + generated);
	const consumedMs = generated * intervalMs;
	const nextTimestamp = nextCount >= max ? now : new Date(lastPackGenerationAt.getTime() + consumedMs);
	return {
		packCount: nextCount,
		lastPackGenerationAt: nextTimestamp,
		nextPackAt: nextCount >= max ? null : new Date(nextTimestamp.getTime() + intervalMs),
	};
}

type ChosenCard = { id: string; rarity: Rarity };

function playableArticle(article: { description: string | null; extract: string | null; articleLength: number }): boolean {
	return article.articleLength >= 500 && !!article.description && !!article.extract;
}

async function chooseCard(rarity: Rarity, rng: SeededRandom, selected: ChosenCard[]): Promise<ChosenCard> {
	const target = rng.next();
	const preferred = RARITIES.slice().sort((a, b) => Math.abs(RARITY_RANK[a] - RARITY_RANK[rarity]) - Math.abs(RARITY_RANK[b] - RARITY_RANK[rarity]));
	const excludedIds = selected.map((item) => item.id);
	// Fetch from the rarity/selectionKey index first. Applying the article
	// predicate before LIMIT made PostgreSQL scan and join a multi-million-row
	// catalogue for every card, often after the transaction had already begun.
	for (const allowDuplicate of [false, true]) {
		for (const candidateRarity of preferred) {
			const baseWhere: Prisma.CardDefinitionWhereInput = {
				rarity: candidateRarity,
				active: true,
				...(!allowDuplicate && excludedIds.length ? { id: { notIn: excludedIds } } : {}),
			};
			for (const selectionKey of [{ gte: target }, { lt: target }]) {
				const indexed = await prisma.cardDefinition.findMany({
					where: { ...baseWhere, selectionKey },
					orderBy: { selectionKey: "asc" },
					take: 24,
					select: { id: true, rarity: true, article: { select: { description: true, extract: true, articleLength: true } } },
				});
				const match = indexed.find((card) => playableArticle(card.article));
				if (match) return { id: match.id, rarity: match.rarity };
				if (indexed.length === 24) {
					const fallback = await prisma.cardDefinition.findFirst({
						where: { ...playableCardWhere(), ...baseWhere, selectionKey },
						orderBy: { selectionKey: "asc" },
						select: { id: true, rarity: true },
					});
					if (fallback) return fallback;
				}
			}
		}
	}
	throw Object.assign(new Error("No active cards are available yet. Run the Wikipedia hydration worker."), { statusCode: 503 });
}

function effectivePackRule(base: { maxPacks: number; packEveryMinutes: number }, catalog: ShopCatalog, upgrades: Array<{ key: string; level: number }>) {
	const effects = computeShopEffects(catalog, upgrades);
	return {
		maxPacks: Math.min(2000, base.maxPacks + effects.storageBonus),
		packEveryMinutes: Math.max(0.05, base.packEveryMinutes * (1 - effects.regenReductionPercent / 100)),
		effects,
	};
}

function resolvePackProfile(
	config: Awaited<ReturnType<typeof getRuntimeGameConfig>>,
	catalog: ShopCatalog,
	packKey: string
): {
	key: string;
	name: string;
	cardsPerPack: number;
	dropRates: PackDropRates;
} {
	if (packKey === "STANDARD") return { key: "STANDARD", name: "Pack standard", cardsPerPack: config.cardsPerPack, dropRates: config.dropRates };
	const product = catalog.packs.find((item) => item.packKey === packKey);
	if (!product) throw Object.assign(new Error("Type de pack inconnu"), { statusCode: 404 });
	return { key: product.packKey, name: product.name, cardsPerPack: product.cardsPerPack, dropRates: product.dropRates };
}

export async function getPackBalance(userId: string) {
	const [config, catalog, user, upgrades, inventory] = await Promise.all([
		getRuntimeGameConfig(),
		getShopCatalog(),
		prisma.user.findUniqueOrThrow({
			where: { id: userId },
			select: { packCount: true, bonusPackCount: true, lastPackGenerationAt: true, role: true },
		}),
		prisma.userShopUpgrade.findMany({ where: { userId }, select: { key: true, level: true } }),
		prisma.userPackInventory.findMany({ where: { userId }, select: { packKey: true, quantity: true } }),
	]);
	const now = new Date();
	const baseRule = config.packRulesByRole[user.role];
	const rule = effectivePackRule(baseRule, catalog, upgrades);
	const state = computePackState(user.packCount, user.lastPackGenerationAt, now, rule.maxPacks, 1 / Math.max(0.01, rule.packEveryMinutes));
	const inventoryByKey = Object.fromEntries(inventory.map((item) => [item.packKey, item.quantity]));
	const standardCount = state.packCount + user.bonusPackCount;
	return {
		count: standardCount,
		regularCount: state.packCount,
		bonus: user.bonusPackCount,
		max: rule.maxPacks,
		nextPackAt: state.nextPackAt,
		packEveryMinutes: rule.packEveryMinutes,
		upgrades: rule.effects,
		packTypes: [
			{
				key: "STANDARD",
				name: "Pack standard",
				description: "Le pack qui se régénère automatiquement.",
				count: standardCount,
				cardsPerPack: config.cardsPerPack,
				dropRates: config.dropRates,
				price: null,
				featured: false,
			},
			...catalog.packs
				.filter((item) => item.enabled || (inventoryByKey[item.packKey] ?? 0) > 0)
				.map((item) => ({
					key: item.packKey,
					name: item.name,
					description: item.description,
					count: inventoryByKey[item.packKey] ?? 0,
					cardsPerPack: item.cardsPerPack,
					dropRates: item.dropRates,
					price: item.enabled ? item.price : null,
					featured: item.featured,
				})),
		],
	};
}

const PACK_OPEN_LOCK_TTL_MS = 30_000;
const PACK_OPEN_REPLAY_WAIT_MS = 5_000;
const PACK_OPEN_REPLAY_POLL_MS = 50;

function sleep(ms: number) {
	return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

async function releasePackOpenLock(lockKey: string, token: string): Promise<void> {
	await redis
		.eval('if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end', 1, lockKey, token)
		.catch(() => undefined);
}

async function withPackOpenLock<T>(input: {
	userId: string;
	idempotencyKey: string;
	findReplay: () => Promise<T | null>;
	work: () => Promise<T>;
}): Promise<T> {
	const lockKey = `wikicard:pack-open-lock:${input.userId}`;
	const token = `${input.idempotencyKey}:${randomUUID()}`;
	const deadline = Date.now() + PACK_OPEN_REPLAY_WAIT_MS;

	while (true) {
		let acquired: string | null;
		try {
			acquired = await redis.set(lockKey, token, "PX", PACK_OPEN_LOCK_TTL_MS, "NX");
		} catch {
			// Data integrity is still protected by the PostgreSQL row lock below.
			// Failing open here keeps pack opening available during a transient Redis issue.
			return input.work();
		}

		if (acquired === "OK") {
			try {
				return await input.work();
			} finally {
				await releasePackOpenLock(lockKey, token);
			}
		}

		const holder = await redis.get(lockKey).catch(() => null);
		if (!holder) continue;
		if (!holder.startsWith(`${input.idempotencyKey}:`)) {
			throw Object.assign(new Error("Une ouverture de pack est déjà en cours"), { statusCode: 409 });
		}

		const replay = await input.findReplay();
		if (replay) return replay;
		if (Date.now() >= deadline) {
			throw Object.assign(new Error("Ouverture de pack toujours en cours"), { statusCode: 409 });
		}
		await sleep(PACK_OPEN_REPLAY_POLL_MS);
	}
}

export async function openPack(userId: string, idempotencyKey: string, packKey = "STANDARD") {
	const [config, catalog] = await Promise.all([getRuntimeGameConfig(), getShopCatalog()]);
	const profile = resolvePackProfile(config, catalog, packKey);
	const now = new Date();
	const existing = await prisma.packOpening.findUnique({
		where: { idempotencyKey },
		include: { cards: { orderBy: { position: "asc" }, include: { definition: { include: { article: true } } } } },
	});
	if (existing) {
		if (existing.userId !== userId || existing.packKey !== profile.key) throw Object.assign(new Error("Idempotency key already used"), { statusCode: 409 });
		return existing;
	}

	return withPackOpenLock({
		userId,
		idempotencyKey,
		findReplay: async () => {
			const replay = await prisma.packOpening.findUnique({
				where: { idempotencyKey },
				include: { cards: { orderBy: { position: "asc" }, include: { definition: { include: { article: true } } } } },
			});
			if (!replay) return null;
			if (replay.userId !== userId || replay.packKey !== profile.key) {
				throw Object.assign(new Error("Idempotency key already used"), { statusCode: 409 });
			}
			return replay;
		},
		work: async () => {
			const replay = await prisma.packOpening.findUnique({
				where: { idempotencyKey },
				include: { cards: { orderBy: { position: "asc" }, include: { definition: { include: { article: true } } } } },
			});
			if (replay) {
				if (replay.userId !== userId || replay.packKey !== profile.key) {
					throw Object.assign(new Error("Idempotency key already used"), { statusCode: 409 });
				}
				return replay;
			}

		if (profile.key === "STANDARD") {
			const [user, upgrades] = await Promise.all([
				prisma.user.findUniqueOrThrow({
					where: { id: userId },
					select: { packCount: true, bonusPackCount: true, lastPackGenerationAt: true, role: true },
				}),
				prisma.userShopUpgrade.findMany({ where: { userId }, select: { key: true, level: true } }),
			]);
			const rule = effectivePackRule(config.packRulesByRole[user.role], catalog, upgrades);
			const state = computePackState(user.packCount, user.lastPackGenerationAt, now, rule.maxPacks, 1 / Math.max(0.01, rule.packEveryMinutes));
			if (user.bonusPackCount < 1 && state.packCount < 1) {
				throw Object.assign(new Error("No pack available yet"), { statusCode: 409 });
			}
		} else {
			const owned = await prisma.userPackInventory.findUnique({ where: { userId_packKey: { userId, packKey: profile.key } }, select: { quantity: true } });
			if (!owned || owned.quantity < 1) throw Object.assign(new Error("Aucun pack de ce type disponible"), { statusCode: 409 });
		}

		const seed = randomBytes(4).readUInt32BE(0) & 0x7fffffff;
		const rng = new SeededRandom(seed);
		const rarities = Array.from({ length: profile.cardsPerPack }, () => drawRarity(profile.dropRates, rng));
		const selected: ChosenCard[] = [];
		for (const rarity of rarities) selected.push(await chooseCard(rarity, rng, selected));
		const pityCard = await chooseCard(config.pityMinimumRarity, rng, selected.slice(1));

		const openingResult = await prisma.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
			const replay = await tx.packOpening.findUnique({ where: { idempotencyKey }, select: { id: true, userId: true, packKey: true } });
			if (replay) {
				if (replay.userId !== userId || replay.packKey !== profile.key) throw Object.assign(new Error("Idempotency key already used"), { statusCode: 409 });
				return { id: replay.id, created: false };
			}
			const user = await tx.user.findUniqueOrThrow({
				where: { id: userId },
				select: { packCount: true, bonusPackCount: true, lastPackGenerationAt: true, pityCounter: true, role: true },
			});
			const upgrades = await tx.userShopUpgrade.findMany({ where: { userId }, select: { key: true, level: true } });
			const baseRule = config.packRulesByRole[user.role];
			const rule = effectivePackRule(baseRule, catalog, upgrades);
			const state = computePackState(user.packCount, user.lastPackGenerationAt, now, rule.maxPacks, 1 / Math.max(0.01, rule.packEveryMinutes));
			const standardPack = profile.key === "STANDARD";
			const useBonusPack = standardPack && user.bonusPackCount > 0;

			if (standardPack) {
				if (!useBonusPack && state.packCount < 1) throw Object.assign(new Error("No pack available yet"), { statusCode: 409 });
			} else {
				const owned = await tx.userPackInventory.findUnique({ where: { userId_packKey: { userId, packKey: profile.key } } });
				if (!owned || owned.quantity < 1) throw Object.assign(new Error("Aucun pack de ce type disponible"), { statusCode: 409 });
				await tx.userPackInventory.update({ where: { id: owned.id }, data: { quantity: { decrement: 1 } } });
			}

			const picked = selected.slice();
			const highest = bestRarity(picked.map((item) => item.rarity));
			if (user.pityCounter >= config.pityThreshold && RARITY_RANK[highest] < RARITY_RANK[config.pityMinimumRarity]) picked[0] = pityCard;
			const orderedPicked = sortCardsByRarityAscending(picked);
			const valid = await tx.cardDefinition.findMany({
				where: { ...playableCardWhere(), id: { in: orderedPicked.map((item) => item.id) } },
				select: { id: true },
			});
			if (valid.length !== new Set(orderedPicked.map((item) => item.id)).size) {
				throw Object.assign(new Error("Card pool changed. Retry the pack opening."), { statusCode: 503 });
			}
			const actualBest = bestRarity(orderedPicked.map((item) => item.rarity));
			const isHigh = RARITY_RANK[actualBest] >= RARITY_RANK.ULTRA_RARE;
			const instanceIds = orderedPicked.map(() => randomUUID());

			const opening = await tx.packOpening.create({
				data: {
					userId,
					idempotencyKey,
					seed,
					packKey: profile.key,
					bestRarity: actualBest,
					cards: {
						create: orderedPicked.map((item, position) => ({
							cardDefinitionId: item.id,
							cardInstanceId: instanceIds[position]!,
							position,
							rarity: item.rarity,
						})),
					},
				},
			});
			await tx.cardInstance.createMany({
				data: orderedPicked.map((item, position) => ({ id: instanceIds[position]!, cardDefinitionId: item.id, ownerId: userId })),
			});
			await tx.user.update({
				where: { id: userId },
				data: {
					...(standardPack
						? {
								packCount: useBonusPack ? state.packCount : state.packCount - 1,
								bonusPackCount: useBonusPack ? user.bonusPackCount - 1 : user.bonusPackCount,
								lastPackGenerationAt: state.lastPackGenerationAt,
							}
						: {}),
					pityCounter: isHigh ? 0 : user.pityCounter + 1,
				},
			});
			return { id: opening.id, created: true };
		});

		const result = await prisma.packOpening.findUniqueOrThrow({
			where: { id: openingResult.id },
			include: { cards: { orderBy: { position: "asc" }, include: { definition: { include: { article: true } } } } },
		});
		if (openingResult.created) {
			await recordGameEvent({ userId, eventType: "OPEN_PACK", idempotencyKey: `pack-open:${result.id}` });
			await Promise.all(
				result.cards.map((card) =>
					recordGameEvent({
						userId,
						eventType: "OBTAIN_CARD",
						idempotencyKey: `card-obtained:${card.cardInstanceId}`,
						metadata: { rarity: card.rarity },
					})
				)
			);
			await synchronizeCollectionQuests(userId);
		}
		return result;
		},
	});
}