import { randomBytes, randomUUID } from "node:crypto";
import { DEFAULT_GAME_CONFIG, RARITY_RANK, RARITIES, SeededRandom, applyPity, drawRarity, type Rarity } from "@wikicard/shared";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { getRuntimeGameConfig } from "./config.service.js";
import { recordGameEvent } from "./quest.service.js";
import { WIKIPEDIA_PLACEHOLDER_IMAGE_TOKENS } from "./wikipedia-eligibility.js";

function bestRarity(rarities: Rarity[]): Rarity {
  return rarities.reduce((best, current) => (RARITY_RANK[current] > RARITY_RANK[best] ? current : best), "BASIC" as Rarity);
}

export function playableCardWhere(): Prisma.CardDefinitionWhereInput {
  return {
    active: true,
    article: { extract: { not: null }, articleLength: { gte: 500 } },
    NOT: { article: { extract: "" } },
    OR: [
      { imageOverrideUrl: { not: null } },
      {
        imageOverrideUrl: null,
        article: {
          imageUrl: { not: null },
          NOT: WIKIPEDIA_PLACEHOLDER_IMAGE_TOKENS.map((token) => ({
            imageUrl: { contains: token, mode: "insensitive" },
          })),
        },
      },
    ],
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

async function chooseCard(tx: Prisma.TransactionClient, rarity: Rarity, rng: SeededRandom, selected: Array<{ id: string; rarity: Rarity }>, available: Partial<Record<Rarity, number>>) {
  const target = rng.next();
  const preferred = RARITIES.slice().sort((a, b) => Math.abs(RARITY_RANK[a] - RARITY_RANK[rarity]) - Math.abs(RARITY_RANK[b] - RARITY_RANK[rarity]));
  const excludedIds = selected.map((item) => item.id);
  // Exhaust distinct definitions before allowing a duplicate in the same pack.
  for (const allowDuplicate of [false, true]) {
    for (const candidateRarity of preferred) {
      const used = selected.filter((item) => item.rarity === candidateRarity).length;
      if ((available[candidateRarity] ?? 0) <= (allowDuplicate ? 0 : used)) continue;
      const where: Prisma.CardDefinitionWhereInput = { ...playableCardWhere(), rarity: candidateRarity, ...(!allowDuplicate && excludedIds.length ? { id: { notIn: excludedIds } } : {}) };
      const card = await tx.cardDefinition.findFirst({ where: { ...where, selectionKey: { gte: target } }, orderBy: { selectionKey: "asc" } })
        ?? await tx.cardDefinition.findFirst({ where, orderBy: { selectionKey: "asc" } });
      if (card) return card;
    }
  }
  throw Object.assign(new Error("No active cards are available yet. Run the Wikipedia hydration worker."), { statusCode: 503 });
}

export async function getPackBalance(userId: string) {
  const config = await getRuntimeGameConfig();
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { packCount: true, lastPackGenerationAt: true } });
    const state = computePackState(user.packCount, user.lastPackGenerationAt, now, config.packMax, config.packsPerMinute);
    if (state.packCount !== user.packCount || state.lastPackGenerationAt.getTime() !== user.lastPackGenerationAt.getTime()) {
      await tx.user.update({ where: { id: userId }, data: { packCount: state.packCount, lastPackGenerationAt: state.lastPackGenerationAt } });
    }
    return { count: state.packCount, max: config.packMax, nextPackAt: state.nextPackAt };
  });
}

export async function openPack(userId: string, idempotencyKey: string) {
  const config = await getRuntimeGameConfig();
  const now = new Date();
  const existing = await prisma.packOpening.findUnique({
    where: { idempotencyKey },
    include: { cards: { orderBy: { position: "asc" }, include: { definition: { include: { article: true } } } } },
  });
  if (existing) return existing;

  const seed = randomBytes(4).readUInt32BE(0) & 0x7fffffff;
  const rng = new SeededRandom(seed);

  const result = await prisma.$transaction(async (tx) => {
    const replay = await tx.packOpening.findUnique({ where: { idempotencyKey }, include: { cards: { orderBy: { position: "asc" }, include: { definition: { include: { article: true } } } } } });
    if (replay) return replay;

    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { packCount: true, lastPackGenerationAt: true, pityCounter: true } });
    const state = computePackState(user.packCount, user.lastPackGenerationAt, now, config.packMax, config.packsPerMinute);
    if (state.packCount < 1) throw Object.assign(new Error("No pack available yet"), { statusCode: 409 });

    const rarities = Array.from({ length: config.cardsPerPack }, () => drawRarity(config.dropRates, rng));
    const highest = bestRarity(rarities);
    if (user.pityCounter >= config.pityThreshold && RARITY_RANK[highest] < RARITY_RANK[config.pityMinimumRarity]) {
      rarities[0] = applyPity(rarities[0] ?? "BASIC", user.pityCounter, config.pityThreshold, config.pityMinimumRarity);
    }
    const availability = Object.fromEntries((await tx.cardDefinition.groupBy({ by: ["rarity"], where: playableCardWhere(), _count: { _all: true } })).map((row) => [row.rarity, row._count._all])) as Partial<Record<Rarity, number>>;
    const selected = [] as Array<{ definition: Awaited<ReturnType<typeof chooseCard>>; rarity: Rarity; instanceId: string }>;
    for (const rarity of rarities) selected.push({ definition: await chooseCard(tx, rarity, rng, selected.map((item) => ({ id: item.definition.id, rarity: item.definition.rarity as Rarity })), availability), rarity, instanceId: randomUUID() });
    const actualBest = bestRarity(selected.map((item) => item.definition.rarity as Rarity));
    const isHigh = RARITY_RANK[actualBest] >= RARITY_RANK.ULTRA_RARE;

    const opening = await tx.packOpening.create({
      data: {
        userId, idempotencyKey, seed, bestRarity: actualBest,
        cards: {
          create: selected.map((item, position) => ({
            cardDefinitionId: item.definition.id,
            cardInstanceId: item.instanceId,
            position,
            rarity: item.definition.rarity,
          })),
        },
      },
    });
    await tx.cardInstance.createMany({
      data: selected.map((item) => ({ id: item.instanceId, cardDefinitionId: item.definition.id, ownerId: userId })),
    });
    await tx.user.update({
      where: { id: userId },
      data: {
        packCount: state.packCount - 1,
        lastPackGenerationAt: state.lastPackGenerationAt,
        pityCounter: isHigh ? 0 : user.pityCounter + 1,
      },
    });

    return tx.packOpening.findUniqueOrThrow({
      where: { id: opening.id },
      include: { cards: { orderBy: { position: "asc" }, include: { definition: { include: { article: true } } } } },
    });
  });
  await recordGameEvent({ userId, eventType: "OPEN_PACK", idempotencyKey: `pack-open:${result.id}` });
  await Promise.all(result.cards.map((card) => recordGameEvent({
    userId, eventType: "OBTAIN_CARD", idempotencyKey: `card-obtained:${card.cardInstanceId}`, metadata: { rarity: card.rarity },
  })));
  return result;
}
