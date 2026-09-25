import { randomBytes, randomUUID } from "node:crypto";
import { RARITY_RANK, RARITIES, SeededRandom, drawRarity, type Rarity } from "@wikicard/shared";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { getRuntimeGameConfig, type RuntimeGameConfig } from "./config.service.js";
import { recordGameEvents, synchronizeCollectionQuests } from "./quest.service.js";

function bestRarity(rarities: Rarity[]): Rarity {
	return rarities.reduce((best, current) => (RARITY_RANK[current] > RARITY_RANK[best] ? current : best), "BASIC" as Rarity);
}

const RARITY_PREFERENCE = Object.fromEntries(
	RARITIES.map((rarity) => [
		rarity,
		RARITIES.slice().sort((a, b) => Math.abs(RARITY_RANK[a] - RARITY_RANK[rarity]) - Math.abs(RARITY_RANK[b] - RARITY_RANK[rarity])),
	]),
) as Record<Rarity, Rarity[]>;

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


const packOpeningInclude = {
	cards: {
		orderBy: { position: "asc" as const },
		select: {
			id: true,
			position: true,
			rarity: true,
			cardInstanceId: true,
			definition: {
				select: {
					id: true,
					rarity: true,
					attack: true,
					defense: true,
					power: true,
					baseValue: true,
					marketValue: true,
					imageOverrideUrl: true,
					article: {
						select: {
							id: true,
							title: true,
							description: true,
							imageUrl: true,
							url: true,
							tags: true,
							avgDailyViews90d: true,
							avgDailyViews365d: true,
						},
					},
				},
			},
		},
	},
} as const;

async function indexedPackCandidates(
	candidateRarity: Rarity,
	target: number,
	wrap: boolean,
	excludedIds: string[],
): Promise<Array<ChosenCard & { playable: boolean }>> {
	const exclusion = excludedIds.length ? Prisma.sql`AND card.id NOT IN (${Prisma.join(excludedIds)})` : Prisma.empty;
	const range = wrap ? Prisma.sql`card."selectionKey" < ${target}` : Prisma.sql`card."selectionKey" >= ${target}`;
	return prisma.$queryRaw<Array<ChosenCard & { playable: boolean }>>(Prisma.sql`
		SELECT candidate.id,
		       candidate.rarity,
		       (
		         article.description IS NOT NULL
		         AND article.description <> ''
		         AND article.extract IS NOT NULL
		         AND article.extract <> ''
		         AND article."articleLength" >= 500
		       ) AS playable
		FROM (
			SELECT card.id, card.rarity, card."wikipediaArticleId", card."selectionKey"
			FROM "CardDefinition" AS card
			WHERE card.rarity = ${candidateRarity}::"Rarity"
			  AND card.active = true
			  AND ${range}
			  ${exclusion}
			ORDER BY card."selectionKey" ASC
			LIMIT 24
		) AS candidate
		JOIN "WikipediaArticle" AS article ON article.id = candidate."wikipediaArticleId"
		ORDER BY candidate."selectionKey" ASC
	`);
}

async function chooseCard(rarity: Rarity, rng: SeededRandom, selected: ChosenCard[]): Promise<ChosenCard> {
	const target = rng.next();
	const preferred = RARITY_PREFERENCE[rarity];
	const excludedIds = selected.map((item) => item.id);
	// Read at most 24 indexed candidate IDs first, then evaluate article
	// playability in SQL. This preserves the index-first plan without hauling
	// article extracts/descriptions across the DB connection on every draw.
	for (const allowDuplicate of [false, true]) {
		for (const candidateRarity of preferred) {
			const activeExclusions = allowDuplicate ? [] : excludedIds;
			const baseWhere: Prisma.CardDefinitionWhereInput = {
				rarity: candidateRarity,
				active: true,
				...(activeExclusions.length ? { id: { notIn: activeExclusions } } : {}),
			};
			for (const [wrap, selectionKey] of [
				[false, { gte: target }],
				[true, { lt: target }],
			] as const) {
				const indexed = await indexedPackCandidates(candidateRarity, target, wrap, activeExclusions);
				const match = indexed.find((card) => card.playable);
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

export async function getPackBalance(userId: string, runtimeConfig?: RuntimeGameConfig) {
	const config = runtimeConfig ?? (await getRuntimeGameConfig());
	for (let attempt = 0; attempt < 2; attempt += 1) {
		const now = new Date();
		const user = await prisma.user.findUniqueOrThrow({
			where: { id: userId },
			select: { packCount: true, lastPackGenerationAt: true, role: true },
		});
		const rule = config.packRulesByRole[user.role];
		if (user.packCount === rule.maxPacks) {
			return { count: rule.maxPacks, max: rule.maxPacks, nextPackAt: null, packEveryMinutes: rule.packEveryMinutes };
		}
		if (user.packCount > rule.maxPacks) {
			const clampedAt = new Date();
			const clamped = await prisma.user.updateMany({
				where: { id: userId, packCount: user.packCount, lastPackGenerationAt: user.lastPackGenerationAt },
				data: { packCount: rule.maxPacks, lastPackGenerationAt: clampedAt },
			});
			if (clamped.count === 1) {
				return { count: rule.maxPacks, max: rule.maxPacks, nextPackAt: null, packEveryMinutes: rule.packEveryMinutes };
			}
			continue;
		}
		const state = computePackState(user.packCount, user.lastPackGenerationAt, now, rule.maxPacks, 1 / Math.max(0.01, rule.packEveryMinutes));
		const changed = state.packCount !== user.packCount || state.lastPackGenerationAt.getTime() !== user.lastPackGenerationAt.getTime();
		if (!changed) return { count: state.packCount, max: rule.maxPacks, nextPackAt: state.nextPackAt, packEveryMinutes: rule.packEveryMinutes };

		const materialized = await prisma.user.updateMany({
			where: { id: userId, packCount: user.packCount, lastPackGenerationAt: user.lastPackGenerationAt },
			data: { packCount: state.packCount, lastPackGenerationAt: state.lastPackGenerationAt },
		});
		if (materialized.count === 1) {
			return { count: state.packCount, max: rule.maxPacks, nextPackAt: state.nextPackAt, packEveryMinutes: rule.packEveryMinutes };
		}
	}

	const now = new Date();
	const user = await prisma.user.findUniqueOrThrow({
		where: { id: userId },
		select: { packCount: true, lastPackGenerationAt: true, role: true },
	});
	const rule = config.packRulesByRole[user.role];
	const state = computePackState(user.packCount, user.lastPackGenerationAt, now, rule.maxPacks, 1 / Math.max(0.01, rule.packEveryMinutes));
	return { count: state.packCount, max: rule.maxPacks, nextPackAt: state.nextPackAt, packEveryMinutes: rule.packEveryMinutes };
}

export async function openPack(userId: string, idempotencyKey: string) {
	const config = await getRuntimeGameConfig();
	const now = new Date();
	const existing = await prisma.packOpening.findUnique({
		where: { idempotencyKey },
		include: packOpeningInclude,
	});
	if (existing) {
		if (existing.userId !== userId) throw Object.assign(new Error("Idempotency key already used"), { statusCode: 409 });
		return { ...existing, packBalance: await getPackBalance(userId, config) };
	}

	const preflightUser = await prisma.user.findUniqueOrThrow({
		where: { id: userId },
		select: { packCount: true, lastPackGenerationAt: true, pityCounter: true, role: true },
	});
	const preflightRule = config.packRulesByRole[preflightUser.role];
	const preflightState = computePackState(
		preflightUser.packCount,
		preflightUser.lastPackGenerationAt,
		now,
		preflightRule.maxPacks,
		1 / Math.max(0.01, preflightRule.packEveryMinutes),
	);
	if (preflightState.packCount < 1) throw Object.assign(new Error("No pack available yet"), { statusCode: 409 });

	const seed = randomBytes(4).readUInt32BE(0) & 0x7fffffff;
	const rng = new SeededRandom(seed);

	const rarities = Array.from({ length: config.cardsPerPack }, () => drawRarity(config.dropRates, rng));
	const selected: ChosenCard[] = [];
	for (const rarity of rarities) selected.push(await chooseCard(rarity, rng, selected));
	const selectedBest = bestRarity(selected.map((item) => item.rarity));
	let pityCard: ChosenCard | null = null;
	if (preflightUser.pityCounter >= config.pityThreshold && RARITY_RANK[selectedBest] < RARITY_RANK[config.pityMinimumRarity]) {
		pityCard = await chooseCard(config.pityMinimumRarity, rng, selected.slice(1));
	}

	const openingResult = await prisma.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
		const replay = await tx.packOpening.findUnique({ where: { idempotencyKey }, select: { id: true, userId: true } });
		if (replay) {
			if (replay.userId !== userId) throw Object.assign(new Error("Idempotency key already used"), { statusCode: 409 });
			return { id: replay.id, created: false };
		}
		const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { packCount: true, lastPackGenerationAt: true, pityCounter: true, role: true } });
		const rule = config.packRulesByRole[user.role];
		const state = computePackState(user.packCount, user.lastPackGenerationAt, now, rule.maxPacks, 1 / Math.max(0.01, rule.packEveryMinutes));
		if (state.packCount < 1) throw Object.assign(new Error("No pack available yet"), { statusCode: 409 });

		const picked = selected.slice();
		const highest = bestRarity(picked.map((item) => item.rarity));
		if (user.pityCounter >= config.pityThreshold && RARITY_RANK[highest] < RARITY_RANK[config.pityMinimumRarity]) {
			pityCard ??= await chooseCard(config.pityMinimumRarity, rng, selected.slice(1));
			picked[0] = pityCard;
		}
		const valid = await tx.cardDefinition.findMany({
			where: { ...playableCardWhere(), id: { in: picked.map((item) => item.id) } },
			select: { id: true },
		});
		if (valid.length !== new Set(picked.map((item) => item.id)).size) {
			throw Object.assign(new Error("Card pool changed. Retry the pack opening."), { statusCode: 503 });
		}
		const actualBest = bestRarity(picked.map((item) => item.rarity));
		const isHigh = RARITY_RANK[actualBest] >= RARITY_RANK.ULTRA_RARE;
		const instanceIds = picked.map(() => randomUUID());

		const opening = await tx.packOpening.create({
			data: {
				userId,
				idempotencyKey,
				seed,
				bestRarity: actualBest,
			},
		});
		await tx.cardInstance.createMany({
			data: picked.map((item, position) => ({ id: instanceIds[position]!, cardDefinitionId: item.id, ownerId: userId })),
		});
		await tx.packOpeningCard.createMany({
			data: picked.map((item, position) => ({
				packOpeningId: opening.id,
				cardDefinitionId: item.id,
				cardInstanceId: instanceIds[position]!,
				position,
				rarity: item.rarity,
			})),
		});
		await tx.user.update({
			where: { id: userId },
			data: {
				packCount: state.packCount - 1,
				lastPackGenerationAt: state.lastPackGenerationAt,
				pityCounter: isHigh ? 0 : user.pityCounter + 1,
			},
		});

		const remainingPackCount = state.packCount - 1;
		const nextPackAt =
			remainingPackCount >= rule.maxPacks ? null : new Date(state.lastPackGenerationAt.getTime() + rule.packEveryMinutes * 60_000);
		return {
			id: opening.id,
			created: true,
			balance: {
				count: remainingPackCount,
				max: rule.maxPacks,
				nextPackAt,
				packEveryMinutes: rule.packEveryMinutes,
			},
		};
	});
	const result = await prisma.packOpening.findUniqueOrThrow({
		where: { id: openingResult.id },
		include: packOpeningInclude,
	});
	if (openingResult.created) {
		await recordGameEvents([
			{ userId, eventType: "OPEN_PACK", idempotencyKey: `pack-open:${result.id}` },
			...result.cards.map((card) => ({
				userId,
				eventType: "OBTAIN_CARD",
				idempotencyKey: `card-obtained:${card.cardInstanceId}`,
				metadata: { rarity: card.rarity },
			})),
		]);
		await synchronizeCollectionQuests(userId);
	}
	const packBalance = openingResult.created ? openingResult.balance : await getPackBalance(userId, config);
	return { ...result, packBalance };
}
