import type { FastifyInstance } from "fastify";
import type { Prisma } from "../../generated/prisma/client.js";
import { Queue } from "bullmq";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { bullConnection } from "../lib/redis.js";
import { jsonSafe } from "../lib/json.js";
import { requireAdmin } from "../services/auth.service.js";
import { invalidateGameConfigCache } from "../services/config.service.js";

const wikipediaQueue = new Queue("wikipedia", { connection: bullConnection });
const auctionQueue = new Queue("auction", { connection: bullConnection });
const maintenanceQueue = new Queue("maintenance", { connection: bullConnection });

export async function adminRoutes(app: FastifyInstance) {
  app.get("/admin/dashboard", async (request) => {
    await requireAdmin(request);
    const since24h = new Date(Date.now() - 86_400_000);
    const [users, activeUsers, newUsers, packs, cards, auctions, battles, guilds, wallet, transactions, rarityDistribution, queueCounts] = await Promise.all([
      prisma.user.count(),
      prisma.session.count({ where: { lastSeenAt: { gte: since24h }, revokedAt: null } }),
      prisma.user.count({ where: { createdAt: { gte: since24h } } }),
      prisma.packOpening.count({ where: { createdAt: { gte: since24h } } }),
      prisma.cardInstance.count(),
      prisma.auction.count({ where: { createdAt: { gte: since24h } } }),
      prisma.battle.count({ where: { createdAt: { gte: since24h } } }),
      prisma.guild.count({ where: { active: true } }),
      prisma.wallet.aggregate({ _sum: { balance: true } }),
      prisma.walletTransaction.count({ where: { createdAt: { gte: since24h } } }),
      prisma.cardDefinition.groupBy({ by: ["rarity"], _count: { _all: true } }),
      Promise.all([wikipediaQueue.getJobCounts(), auctionQueue.getJobCounts(), maintenanceQueue.getJobCounts()]),
    ]);
    return jsonSafe({ users, activeUsers, newUsers, packsOpened24h: packs, cardInstances: cards, auctions24h: auctions, battles24h: battles, guilds, creditsInCirculation: wallet._sum.balance ?? 0n, transactions24h: transactions, rarityDistribution, queues: { wikipedia: queueCounts[0], auction: queueCounts[1], maintenance: queueCounts[2] } });
  });

  app.get("/admin/users", async (request) => {
    await requireAdmin(request);
    const query = z.object({ q: z.string().max(120).optional(), role: z.enum(["USER", "VIP", "ADMIN"]).optional(), status: z.enum(["ACTIVE", "SUSPENDED", "BANNED", "DELETED"]).optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(50) }).parse(request.query);
    const where: any = { ...(query.role ? { role: query.role } : {}), ...(query.status ? { status: query.status } : {}), ...(query.q ? { OR: [{ username: { contains: query.q, mode: "insensitive" } }, { email: { contains: query.q, mode: "insensitive" } }] } : {}) };
    const [items, total] = await Promise.all([
      prisma.user.findMany({ where, skip: (query.page - 1) * query.limit, take: query.limit, orderBy: { createdAt: "desc" }, select: { id: true, username: true, email: true, role: true, status: true, level: true, xp: true, wins: true, losses: true, createdAt: true, wallet: { select: { balance: true } }, _count: { select: { cards: true, decks: true, battlePlayers: true } } } }),
      prisma.user.count({ where }),
    ]);
    return jsonSafe({ items, total });
  });

  app.patch("/admin/users/:id", async (request) => {
    const admin = await requireAdmin(request);
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const change = z.object({ role: z.enum(["USER", "VIP", "ADMIN"]).optional(), status: z.enum(["ACTIVE", "SUSPENDED", "BANNED"]).optional(), reason: z.string().trim().min(5).max(500) }).parse(request.body);
    const before = await prisma.user.findUniqueOrThrow({ where: { id }, select: { role: true, status: true } });
    const after = await prisma.user.update({ where: { id }, data: { ...(change.role ? { role: change.role } : {}), ...(change.status ? { status: change.status } : {}) }, select: { role: true, status: true } });
    await prisma.auditLog.create({ data: { actorUserId: admin.id, action: "USER_UPDATE", targetType: "User", targetId: id, reason: change.reason, before, after } });
    if (change.status && change.status !== "ACTIVE") await prisma.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    return after;
  });

  app.post("/admin/users/:id/credits", async (request) => {
    const admin = await requireAdmin(request);
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = z.object({ amount: z.coerce.bigint().refine((v) => v !== 0n), reason: z.string().trim().min(5).max(500), idempotencyKey: z.string().uuid() }).parse(request.body);
    return jsonSafe(await prisma.$transaction(async (tx) => {
      const duplicate = await tx.walletTransaction.findUnique({ where: { idempotencyKey: body.idempotencyKey } });
      if (duplicate) return duplicate;
      await tx.$queryRaw`SELECT id FROM "Wallet" WHERE "userId" = ${id}::uuid FOR UPDATE`;
      const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId: id } });
      const after = wallet.balance + body.amount;
      if (after < 0n) throw Object.assign(new Error("Cannot make wallet negative"), { statusCode: 409 });
      await tx.wallet.update({ where: { id: wallet.id }, data: { balance: after, version: { increment: 1 } } });
      const entry = await tx.walletTransaction.create({ data: { walletId: wallet.id, amount: body.amount, balanceBefore: wallet.balance, balanceAfter: after, type: body.amount > 0n ? "ADMIN_GRANT" : "ADMIN_REMOVE", originType: "AdminAction", originId: admin.id, idempotencyKey: body.idempotencyKey, metadata: { reason: body.reason, adminId: admin.id } } });
      await tx.auditLog.create({ data: { actorUserId: admin.id, action: body.amount > 0n ? "CREDITS_ADD" : "CREDITS_REMOVE", targetType: "User", targetId: id, reason: body.reason, before: { balance: wallet.balance.toString() }, after: { balance: after.toString(), amount: body.amount.toString() } } });
      return entry;
    }));
  });

  app.get("/admin/cards", async (request) => {
    await requireAdmin(request);
    const query = z.object({ q: z.string().max(120).optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(50) }).parse(request.query);
    return jsonSafe(await prisma.cardDefinition.findMany({ where: query.q ? { article: { title: { contains: query.q, mode: "insensitive" } } } : {}, skip: (query.page - 1) * query.limit, take: query.limit, orderBy: { updatedAt: "desc" }, include: { article: true, _count: { select: { instances: true } } } }));
  });

  app.patch("/admin/cards/:id", async (request) => {
    const admin = await requireAdmin(request);
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const change = z.object({ rarityOverride: z.enum(["BASIC", "COMMON", "ULTRA_COMMON", "RARE", "ULTRA_RARE", "LEGENDARY", "MYTHIC"]).nullable().optional(), attackOverride: z.number().int().min(0).max(10000).nullable().optional(), defenseOverride: z.number().int().min(0).max(10000).nullable().optional(), baseValueOverride: z.coerce.bigint().positive().nullable().optional(), imageOverrideUrl: z.string().url().nullable().optional(), active: z.boolean().optional(), reason: z.string().min(5).max(500) }).parse(request.body);
    const before = await prisma.cardDefinition.findUniqueOrThrow({ where: { id } });
    const data = { ...change } as any;
    delete data.reason;
    const after = await prisma.cardDefinition.update({ where: { id }, data });
    await prisma.auditLog.create({ data: { actorUserId: admin.id, action: "CARD_OVERRIDE", targetType: "CardDefinition", targetId: id, reason: change.reason, before: JSON.parse(JSON.stringify(before, (_k, v) => typeof v === "bigint" ? v.toString() : v)), after: JSON.parse(JSON.stringify(after, (_k, v) => typeof v === "bigint" ? v.toString() : v)) } });
    return jsonSafe(after);
  });

  app.post("/admin/cards/:id/recalculate", async (request) => {
    const admin = await requireAdmin(request);
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const card = await prisma.cardDefinition.findUniqueOrThrow({ where: { id }, include: { article: true } });
    const job = await wikipediaQueue.add("hydrate", { title: card.article.title, requestedBy: admin.id, recalculateCardId: id }, { jobId: `recalc:${id}:${Date.now()}`, removeOnComplete: 1000 });
    return { queued: true, jobId: job.id };
  });

  app.get("/admin/settings", async (request) => {
    await requireAdmin(request);
    return jsonSafe({ game: await prisma.gameConfig.findMany({ orderBy: { key: "asc" } }), rarities: await prisma.rarityConfig.findMany({ orderBy: { minScore: "asc" } }) });
  });

  app.put("/admin/settings/:key", async (request) => {
    const admin = await requireAdmin(request);
    const { key } = z.object({ key: z.string().min(2).max(80) }).parse(request.params);
    const body = z.object({ value: z.json().refine((candidate) => candidate !== null, "Configuration value cannot be null"), reason: z.string().min(5).max(500) }).parse(request.body);
    const configValue = body.value as Prisma.InputJsonValue;
    const before = await prisma.gameConfig.findUnique({ where: { key } });
    const row = await prisma.gameConfig.upsert({ where: { key }, create: { key, value: configValue }, update: { value: configValue, version: { increment: 1 } } });
    await prisma.auditLog.create({ data: { actorUserId: admin.id, action: "GAME_CONFIG_UPDATE", targetType: "GameConfig", targetId: row.id, reason: body.reason, ...(before ? { before: { value: before.value } as Prisma.InputJsonValue } : {}), after: { value: row.value } as Prisma.InputJsonValue } });
    await invalidateGameConfigCache();
    return row;
  });

  app.get("/admin/economy", async (request) => {
    await requireAdmin(request);
    const since24h = new Date(Date.now() - 86_400_000);
    const [mass, tx, sold, topCards] = await Promise.all([
      prisma.wallet.aggregate({ _sum: { balance: true }, _avg: { balance: true } }),
      prisma.walletTransaction.findMany({ where: { createdAt: { gte: since24h } }, select: { amount: true, type: true } }),
      prisma.auction.aggregate({ where: { status: "SETTLED", settledAt: { gte: since24h }, winnerId: { not: null } }, _avg: { currentPrice: true }, _count: { id: true } }),
      prisma.cardDefinition.findMany({ orderBy: { marketValue: "desc" }, take: 20, include: { article: { select: { title: true } }, _count: { select: { instances: true } } } }),
    ]);
    const created = tx.filter((e) => e.amount > 0n).reduce((sum, e) => sum + e.amount, 0n);
    const destroyedOrHeld = tx.filter((e) => e.amount < 0n).reduce((sum, e) => sum + (-e.amount), 0n);
    return jsonSafe({ mass, created24h: created, spentOrHeld24h: destroyedOrHeld, sales24h: sold, topCards });
  });

  app.get("/admin/auctions", async (request) => {
    await requireAdmin(request);
    return jsonSafe(await prisma.auction.findMany({ orderBy: { createdAt: "desc" }, take: 100, include: { seller: { select: { username: true } }, winner: { select: { username: true } }, cardInstance: { include: { definition: { include: { article: { select: { title: true } } } } } }, _count: { select: { bids: true } } } }));
  });

  app.get("/admin/quests", async (request) => { await requireAdmin(request); return jsonSafe(await prisma.quest.findMany({ orderBy: [{ cadence: "asc" }, { createdAt: "desc" }], include: { _count: { select: { progress: true } } } })); });
  app.get("/admin/guilds", async (request) => { await requireAdmin(request); return jsonSafe(await prisma.guild.findMany({ orderBy: { createdAt: "desc" }, take: 100, include: { owner: { select: { username: true } }, _count: { select: { members: true } } } })); });
  app.get("/admin/battles", async (request) => { await requireAdmin(request); return jsonSafe(await prisma.battle.findMany({ orderBy: { createdAt: "desc" }, take: 100, include: { challenger: { select: { username: true } }, opponent: { select: { username: true } }, turns: { orderBy: { turn: "asc" } } } })); });
  app.get("/admin/jobs", async (request) => {
    await requireAdmin(request);
    const [wiki, auction, maintenance] = await Promise.all([wikipediaQueue.getJobCounts(), auctionQueue.getJobCounts(), maintenanceQueue.getJobCounts()]);
    const failed = await Promise.all([wikipediaQueue.getFailed(0, 25), auctionQueue.getFailed(0, 25), maintenanceQueue.getFailed(0, 25)]);
    return { counts: { wikipedia: wiki, auction, maintenance }, failed: failed.flat().map((job) => ({ id: job.id, queue: job.queueName, name: job.name, failedReason: job.failedReason, timestamp: job.timestamp })) };
  });

  app.get("/admin/audit-logs", async (request) => {
    await requireAdmin(request);
    return jsonSafe(await prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 250, include: { actor: { select: { username: true } } } }));
  });
}
