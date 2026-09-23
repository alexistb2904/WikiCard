import { Queue, Worker } from "bullmq";
import { bullConnection, redis } from "../lib/redis.js";
import { jobKey } from "../lib/queues.js";
import { prisma } from "../lib/prisma.js";
import { wikipediaService } from "../services/wikipedia.service.js";
import { settleAuction } from "../services/market.service.js";

const wikipediaQueue = new Queue("wikipedia", { connection: bullConnection });
const maintenanceQueue = new Queue("maintenance", { connection: bullConnection });
const auctionQueue = new Queue("auction", { connection: bullConnection });

new Worker("wikipedia", async (job) => {
  if (job.name === "hydrate") return wikipediaService.hydrate(String(job.data.title));
  if (job.name === "catalog-page") {
    const cursor = typeof job.data.cursor === "string" ? job.data.cursor : undefined;
    const page = await wikipediaService.catalogPage(cursor);
    if (page.pages.length) {
      await prisma.wikipediaArticle.createMany({
        data: page.pages.map((item) => ({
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
    if (page.next) await wikipediaQueue.add("catalog-page", { cursor: page.next }, { jobId: jobKey("catalog", page.next), removeOnComplete: 50, removeOnFail: 1000 });
    const scanned = page.pages.length + page.rejected;
    return {
      scanned,
      imported: page.pages.length,
      rejected: page.rejected,
      rejectionReasons: page.rejectionReasons,
      next: page.next ?? null,
    };
  }
  if (job.name === "hydrate-stale") {
    const staleBefore = new Date(Date.now() - 14 * 86_400_000);
    const articles = await prisma.wikipediaArticle.findMany({
      where: { OR: [{ hydratedAt: null }, { statsUpdatedAt: { lt: staleBefore } }] },
      orderBy: [{ avgDailyViews365d: "desc" }, { cataloguedAt: "asc" }], take: 100, select: { title: true },
    });
    for (const article of articles) await wikipediaQueue.add("hydrate", { title: article.title }, { jobId: jobKey("hydrate", article.title), removeOnComplete: 500, removeOnFail: 5000 });
    return { queued: articles.length };
  }
  throw new Error(`Unknown Wikipedia job ${job.name}`);
}, { connection: bullConnection, concurrency: 4, limiter: { max: 40, duration: 60_000 } });

new Worker("auction", async (job) => {
  if (job.name === "settle-overdue") {
    const overdue = await prisma.auction.findMany({ where: { status: "ACTIVE", endsAt: { lte: new Date() } }, select: { id: true }, orderBy: { endsAt: "asc" }, take: 100 });
    for (const auction of overdue) await settleAuction(auction.id);
    return { settled: overdue.length };
  }
  if (job.name !== "settle") throw new Error(`Unknown auction job ${job.name}`);
  return settleAuction(String(job.data.auctionId));
}, { connection: bullConnection, concurrency: 8 });

new Worker("maintenance", async (job) => {
  if (job.name === "guild-power") {
    const guilds = await prisma.guild.findMany({ where: { active: true }, include: { members: { select: { userId: true } } } });
    for (const guild of guilds) {
      const memberIds = guild.members.map((m) => m.userId);
      if (!memberIds.length) continue;
      const topCards = await prisma.cardInstance.findMany({ where: { ownerId: { in: memberIds } }, orderBy: { definition: { power: "desc" } }, take: 30, select: { cardDefinitionId: true, definition: { select: { power: true, rarityScore: true } } } });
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

await wikipediaQueue.upsertJobScheduler("hydrate-stale", { every: 60_000 }, { name: "hydrate-stale", data: {} });
await auctionQueue.upsertJobScheduler("settle-overdue", { every: 60_000 }, { name: "settle-overdue", data: {} });
await maintenanceQueue.upsertJobScheduler("guild-power", { every: 15 * 60_000 }, { name: "guild-power", data: {} });

console.log("WikiCard workers started");
process.on("SIGTERM", async () => { await Promise.allSettled([auctionQueue.close(), wikipediaQueue.close(), maintenanceQueue.close(), redis.quit(), bullConnection.quit(), prisma.$disconnect()]); process.exit(0); });
