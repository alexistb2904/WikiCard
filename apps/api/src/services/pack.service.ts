import { randomBytes, randomUUID } from "node:crypto";
import { RARITY_RANK, RARITIES, SeededRandom, drawRarity, type Rarity } from "@wikicard/shared";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { getRuntimeGameConfig } from "./config.service.js";
import { recordGameEvent, synchronizeCollectionQuests } from "./quest.service.js";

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

export async function getPackBalance(userId: string) {
	const config = await getRuntimeGameConfig();
	const now = new Date();
	return prisma.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
		const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { packCount: true, bonusPackCount: true, lastPackGenerationAt: true, role: true } });
		const rule = config.packRulesByRole[user.role];
		const state = computePackState(user.packCount, user.lastPackGenerationAt, now, rule.maxPacks, 1 / Math.max(0.01, rule.packEveryMinutes));
		if (state.packCount !== user.packCount || state.lastPackGenerationAt.getTime() !== user.lastPackGenerationAt.getTime()) {
			await tx.user.update({ where: { id: userId }, data: { packCount: state.packCount, lastPackGenerationAt: state.lastPackGenerationAt } });
		}
		return { count: state.packCount + user.bonusPackCount, regularCount: state.packCount, bonus: user.bonusPackCount, max: rule.maxPacks, nextPackAt: state.nextPackAt, packEveryMinutes: rule.packEveryMinutes };
	});
}

export async function openPack(userId: string, idempotencyKey: string) {
	const config = await getRuntimeGameConfig();
	const now = new Date();
	const existing = await prisma.packOpening.findUnique({
		where: { idempotencyKey },
		include: { cards: { orderBy: { position: "asc" }, include: { definition: { include: { article: true } } } } },
	});
	if (existing) {
		if (existing.userId !== userId) throw Object.assign(new Error("Idempotency key already used"), { statusCode: 409 });
		return existing;
	}

	const seed = randomBytes(4).readUInt32BE(0) & 0x7fffffff;
	const rng = new SeededRandom(seed);

	const rarities = Array.from({ length: config.cardsPerPack }, () => drawRarity(config.dropRates, rng));
	const selected: ChosenCard[] = [];
	for (const rarity of rarities) selected.push(await chooseCard(rarity, rng, selected));
	const pityCard = await chooseCard(config.pityMinimumRarity, rng, selected.slice(1));

	const openingResult = await prisma.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
		const replay = await tx.packOpening.findUnique({ where: { idempotencyKey }, select: { id: true, userId: true } });
		if (replay) {
			if (replay.userId !== userId) throw Object.assign(new Error("Idempotency key already used"), { statusCode: 409 });
			return { id: replay.id, created: false };
		}
		const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { packCount: true, bonusPackCount: true, lastPackGenerationAt: true, pityCounter: true, role: true } });
		const rule = config.packRulesByRole[user.role];
		const state = computePackState(user.packCount, user.lastPackGenerationAt, now, rule.maxPacks, 1 / Math.max(0.01, rule.packEveryMinutes));
		const useBonusPack = user.bonusPackCount > 0;
		if (!useBonusPack && state.packCount < 1) throw Object.assign(new Error("No pack available yet"), { statusCode: 409 });

		const picked = selected.slice();
		const highest = bestRarity(picked.map((item) => item.rarity));
		if (user.pityCounter >= config.pityThreshold && RARITY_RANK[highest] < RARITY_RANK[config.pityMinimumRarity]) {
			picked[0] = pityCard;
		}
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
				packCount: useBonusPack ? state.packCount : state.packCount - 1,
				bonusPackCount: useBonusPack ? user.bonusPackCount - 1 : user.bonusPackCount,
				lastPackGenerationAt: state.lastPackGenerationAt,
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
}
