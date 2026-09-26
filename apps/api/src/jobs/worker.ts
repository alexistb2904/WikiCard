import { Queue, Worker } from "bullmq";
import { RARITY_ENGINE_VERSION } from "@wikicard/shared";
import { bullConnection, redis } from "../lib/redis.js";
import { jobKey } from "../lib/queues.js";
import { prisma } from "../lib/prisma.js";
import { jsonSafe } from "../lib/json.js";
import { wikipediaService, WikipediaScanCancelledError } from "../services/wikipedia.service.js";
import { evaluateWikipediaEligibility, type WikipediaRejectionReason } from "../services/wikipedia-eligibility.js";
import { finishWikipediaScan, getWikipediaScan, updateWikipediaScan } from "../services/wikipedia-scan.service.js";
import { settleAuction } from "../services/market.service.js";
import { RARITY_REGRADE_BATCH_SIZE, regradeStoredCardsBatch } from "../services/rarity-regrade.service.js";
import { finalizePreviousGuildWeek } from "../services/guild-competition.service.js";
import { settleOverdueArena } from "../services/arena.service.js";
import { areWikipediaWorkersPaused, wikipediaWorkersShouldContinue } from "../services/wikipedia-worker-control.service.js";

const wikipediaQueue = new Queue("wikipedia", { connection: bullConnection });
const maintenanceQueue = new Queue("maintenance", { connection: bullConnection });
const auctionQueue = new Queue("auction", { connection: bullConnection });
const battleQueue = new Queue("battle-arena", { connection: bullConnection });

function mergeRejectionReasons(
  current: Partial<Record<WikipediaRejectionReason, number>> = {},
  next: Partial<Record<WikipediaRejectionReason, number>> = {},
) {
  const merged = { ...current };
  for (const [reason, count] of Object.entries(next)) {
    const key = reason as WikipediaRejectionReason;
    merged[key] = (merged[key] ?? 0) + Number(count ?? 0);
  }
  return merged;
}

const wikipediaWorker = new Worker("wikipedia", async (job) => {
  if (await areWikipediaWorkersPaused()) return { status: "paused", job: job.name };

  if (job.name === "hydrate") {
    try {
      return jsonSafe(await wikipediaService.hydrate(String(job.data.title), wikipediaWorkersShouldContinue));
    } catch (error) {
      if (error instanceof WikipediaScanCancelledError && await areWikipediaWorkersPaused()) return { status: "cancelled", reason: "workers-paused" };
      throw error;
    }
  }

  if (job.name === "catalog-page") {
    const cursor = typeof job.data.cursor === "string" ? job.data.cursor : undefined;
    const scanId = String(job.data.scanId ?? job.id ?? "legacy-scan");
    const requestedBy = String(job.data.requestedBy ?? "system");
    const pageNumber = Math.max(1, Number(job.data.pageNumber ?? 1));
    const startedAt = Number(job.data.startedAt ?? Date.now());
    const previous = {
      scanned: Math.max(0, Number(job.data.stats?.scanned ?? 0)),
      imported: Math.max(0, Number(job.data.stats?.imported ?? 0)),
      rejected: Math.max(0, Number(job.data.stats?.rejected ?? 0)),
      rejectionReasons: (job.data.stats?.rejectionReasons ?? {}) as Partial<Record<WikipediaRejectionReason, number>>,
    };
    const cancelled = async () => (await getWikipediaScan(scanId))?.status === "cancelled" || (await areWikipediaWorkersPaused());
    if (await cancelled()) return { scanId, status: "cancelled" };

    await updateWikipediaScan(scanId, {
      status: job.attemptsMade > 0 ? "retrying" : "running",
      requestedBy,
      startedAt,
      pageNumber,
      ...(cursor ? { cursor } : {}),
      ...previous,
      lastError: undefined,
    });
    await job.updateProgress({ phase: "fetching", scanId, pageNumber, cursor: cursor ?? null, ...previous });

    let page;
    try {
      page = await wikipediaService.catalogPage(cursor, async () => !(await cancelled()));
    } catch (error) {
      if (error instanceof WikipediaScanCancelledError || await cancelled()) return { scanId, status: "cancelled" };
      const message = error instanceof Error ? error.message : String(error);
      await updateWikipediaScan(scanId, { status: "retrying", pageNumber, ...(cursor ? { cursor } : {}), lastError: message });
      await job.updateProgress({ phase: "retrying", scanId, pageNumber, cursor: cursor ?? null, error: message, ...previous });
      throw error;
    }
    if (await cancelled()) return { scanId, status: "cancelled" };

    // Defence in depth: even though catalogPage already filters candidates,
    // validate the exact rows again immediately before persistence.
    const safePages = page.pages.filter((item) => evaluateWikipediaEligibility({
      pageid: item.pageid,
      ns: 0,
      title: item.title,
      extract: item.extract,
      length: item.articleLength,
      ...(item.imageUrl ? { thumbnail: { source: item.imageUrl } } : {}),
      pageprops: {},
    }).eligible);
    const rejectedAtPersistence = page.pages.length - safePages.length;
    if (safePages.length) {
      if (await cancelled()) return { scanId, status: "cancelled" };
      await prisma.wikipediaArticle.createMany({
        data: safePages.map((item) => ({
          pageId: BigInt(item.pageid),
          title: item.title,
          normalizedTitle: item.title.toLocaleLowerCase("fr-FR"),
          description: item.description,
          extract: item.extract,
          url: item.url,
          imageUrl: item.imageUrl,
          articleLength: item.articleLength,
          rawMetadata: { eligibility: { eligible: true, source: "catalog" } },
        })),
        skipDuplicates: true,
      });
    }

    const pageReasons = rejectedAtPersistence
      ? mergeRejectionReasons(page.rejectionReasons, { "missing-page": rejectedAtPersistence })
      : page.rejectionReasons;
    const totals = {
      scanned: previous.scanned + page.pages.length + page.rejected,
      imported: previous.imported + safePages.length,
      rejected: previous.rejected + page.rejected + rejectedAtPersistence,
      rejectionReasons: mergeRejectionReasons(previous.rejectionReasons, pageReasons),
    };
    const hasNext = Boolean(page.next);

    await updateWikipediaScan(scanId, {
      status: "running",
      requestedBy,
      startedAt,
      pageNumber,
      ...(page.next ? { cursor: page.next } : {}),
      ...totals,
      lastError: undefined,
    });
    await job.updateProgress({ phase: hasNext ? "continuing" : "completed", scanId, pageNumber, cursor: page.next ?? null, ...totals });

    if (await cancelled()) return { scanId, status: "cancelled" };
    if (page.next) {
      await wikipediaQueue.add("catalog-page", {
        cursor: page.next,
        scanId,
        requestedBy,
        pageNumber: pageNumber + 1,
        startedAt,
        stats: totals,
      }, {
        jobId: jobKey("catalog", `${scanId}:${page.next}`),
        attempts: 8,
        backoff: { type: "exponential", delay: 5_000 },
        removeOnComplete: 500,
        removeOnFail: 5000,
      });
    } else {
      await finishWikipediaScan(scanId, "completed", { pageNumber, ...totals, lastError: undefined });
    }

    return {
      scanId,
      status: hasNext ? "continuing" : "completed",
      pageNumber,
      ...totals,
      next: page.next ?? null,
    };
  }

  if (job.name === "hydrate-stale") {
    const [waiting, active, delayed] = await Promise.all([
      wikipediaQueue.getWaitingCount(),
      wikipediaQueue.getActiveCount(),
      wikipediaQueue.getDelayedCount(),
    ]);
    if (waiting + active + delayed > 40) return { queued: 0, deferred: true, queueDepth: waiting + active + delayed };

    const staleBefore = new Date(Date.now() - 14 * 86_400_000);
    const candidates = await prisma.cardDefinition.findMany({
      where: {
        active: true,
        article: { OR: [{ hydratedAt: null }, { statsUpdatedAt: { lt: staleBefore } }] },
      },
      orderBy: [{ rarityScore: "desc" }, { createdAt: "asc" }],
      take: 20,
      select: { article: { select: { title: true } } },
    });
    for (const candidate of candidates) {
      if (await areWikipediaWorkersPaused()) return { queued: 0, deferred: true, queueDepth: waiting + active + delayed, paused: true };
      const article = candidate.article;
      await wikipediaQueue.add("hydrate", { title: article.title }, {
        jobId: jobKey("hydrate", article.title),
        attempts: 6,
        backoff: { type: "exponential", delay: 5_000 },
        removeOnComplete: 1000,
        removeOnFail: 5000,
      });
    }
    return { queued: candidates.length, deferred: false, queueDepth: waiting + active + delayed };
  }

  if (job.name === "regrade-rarity") {
    if (await areWikipediaWorkersPaused()) return { inspected: 0, updated: 0, paused: true };
    const completionKey = `wikicard:wikipedia:rarity-regrade:${RARITY_ENGINE_VERSION}:complete`;
    if (await redis.get(completionKey)) return { inspected: 0, updated: 0, alreadyComplete: true };
    const result = await regradeStoredCardsBatch(RARITY_REGRADE_BATCH_SIZE, wikipediaWorkersShouldContinue);
    if (!result.stopped && result.inspected < RARITY_REGRADE_BATCH_SIZE) await redis.set(completionKey, "1", "EX", 24 * 60 * 60);
    return result;
  }

  throw new Error(`Unknown Wikipedia job ${job.name}`);
}, {
  connection: bullConnection,
  concurrency: 2,
  limiter: { max: 12, duration: 60_000 },
});

wikipediaWorker.on("failed", (job, error) => {
  if (!job || job.name !== "catalog-page") return;
  const attempts = Number(job.opts.attempts ?? 1);
  if (job.attemptsMade < attempts) return;
  const scanId = String(job.data.scanId ?? job.id ?? "");
  if (!scanId) return;
  void finishWikipediaScan(scanId, "failed", {
    pageNumber: Math.max(1, Number(job.data.pageNumber ?? 1)),
    lastError: error.message,
  });
});

new Worker("auction", async (job) => {
  if (job.name === "settle-overdue") {
    const overdue = await prisma.auction.findMany({ where: { status: "ACTIVE", endsAt: { lte: new Date() } }, select: { id: true }, orderBy: { endsAt: "asc" }, take: 100 });
    for (const auction of overdue) await settleAuction(auction.id);
    return { settled: overdue.length };
  }
  if (job.name !== "settle") throw new Error(`Unknown auction job ${job.name}`);
  return settleAuction(String(job.data.auctionId));
}, { connection: bullConnection, concurrency: 8 });

new Worker("battle-arena", async (job) => {
  if (job.name === "deadline") return settleOverdueArena(String(job.data.battleId));
  if (job.name === "catch-up") {
    const overdue = await prisma.battle.findMany({ where: { status: "ACTIVE", battleEngineVersion: "arena-v1", turnDeadline: { lte: new Date() } }, select: { id: true }, orderBy: { turnDeadline: "asc" }, take: 250 });
    for (const battle of overdue) await settleOverdueArena(battle.id);
    return { overdue: overdue.length };
  }
  throw new Error(`Unknown arena job ${job.name}`);
}, { connection: bullConnection, concurrency: 12 });

new Worker("maintenance", async (job) => {
  if (job.name === "friend-message-retention") {
    const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const result = await prisma.friendMessage.deleteMany({ where: { createdAt: { lt: cutoff } } });
    return { deleted: result.count, retentionDays: 7 };
  }

  if (job.name === "guild-week-finalize") {
    return finalizePreviousGuildWeek();
  }

  if (job.name === "guild-power") {
    const guilds = await prisma.guild.findMany({ where: { active: true }, include: { members: { select: { userId: true } } } });
    for (const guild of guilds) {
      const memberIds = guild.members.map((m) => m.userId);
      if (!memberIds.length) continue;
      const topCards = await prisma.cardInstance.findMany({ where: { ownerId: { in: memberIds }, recycledAt: null }, orderBy: { definition: { power: "desc" } }, take: 30, select: { cardDefinitionId: true, definition: { select: { power: true, rarityScore: true } } } });
      const users = await prisma.user.findMany({ where: { id: { in: memberIds } }, select: { wins: true, losses: true, xp: true } });
      const cardPower = topCards.reduce((sum, c) => sum + c.definition.power, 0) / Math.max(1, topCards.length);
      const diversity = new Set(topCards.map((c) => c.cardDefinitionId)).size / Math.max(1, topCards.length);
      const wins = users.reduce((sum, u) => sum + u.wins, 0);
      const games = users.reduce((sum, u) => sum + u.wins + u.losses, 0);
      const winRate = games ? wins / games : 0;
      const progression = Math.log10(1 + users.reduce((sum, u) => sum + u.xp, 0)) / 6;
      const power = cardPower * 0.65 + diversity * 1500 + winRate * 1200 + Math.min(1, progression) * 900;
      await prisma.guild.update({ where: { id: guild.id }, data: { power, powerVersion: "guild-power-v1" } });
    }
    return { guilds: guilds.length };
  }
  throw new Error(`Unknown maintenance job ${job.name}`);
}, { connection: bullConnection, concurrency: 2 });

await wikipediaQueue.upsertJobScheduler("hydrate-stale", { every: 5 * 60_000 }, { name: "hydrate-stale", data: {} });
await wikipediaQueue.upsertJobScheduler("regrade-rarity-v2", { every: 60_000 }, { name: "regrade-rarity", data: {} });
await auctionQueue.upsertJobScheduler("settle-overdue", { every: 60_000 }, { name: "settle-overdue", data: {} });
await battleQueue.upsertJobScheduler("arena-catch-up", { every: 10_000 }, { name: "catch-up", data: {} });
await maintenanceQueue.upsertJobScheduler("guild-power", { every: 15 * 60_000 }, { name: "guild-power", data: {} });
await maintenanceQueue.upsertJobScheduler("guild-week-finalize", { every: 60 * 60_000 }, { name: "guild-week-finalize", data: {} });
await maintenanceQueue.upsertJobScheduler("friend-message-retention", { every: 60 * 60_000 }, { name: "friend-message-retention", data: {} });

console.log("WikiCard workers started");
process.on("SIGTERM", async () => {
  await Promise.allSettled([
    wikipediaWorker.close(),
    auctionQueue.close(),
    battleQueue.close(),
    wikipediaQueue.close(),
    maintenanceQueue.close(),
    redis.quit(),
    bullConnection.quit(),
    prisma.$disconnect(),
  ]);
  process.exit(0);
});
