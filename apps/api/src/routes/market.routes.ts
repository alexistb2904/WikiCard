import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { getAuctionQueue, jobKey } from "../lib/queues.js";
import { jsonSafe } from "../lib/json.js";
import { requireUser } from "../services/auth.service.js";
import { getRuntimeGameConfig } from "../services/config.service.js";
import { createAuction, createAuctionsBatch, placeBid } from "../services/market.service.js";

export async function marketRoutes(app: FastifyInstance) {
	app.get("/market", async (request) => {
		await requireUser(request);
		const query = z
			.object({
				q: z.string().max(120).optional(),
				rarity: z.string().optional(),
				page: z.coerce.number().int().min(1).default(1),
				limit: z.coerce.number().int().min(1).max(60).default(24),
			})
			.parse(request.query);
		const where: any = {
			status: "ACTIVE",
			endsAt: { gt: new Date() },
			...(query.rarity ? { cardInstance: { definition: { rarity: query.rarity } } } : {}),
			...(query.q ? { cardInstance: { definition: { article: { title: { contains: query.q, mode: "insensitive" } } } } } : {}),
		};
		const [items, total] = await Promise.all([
			prisma.auction.findMany({
				where,
				orderBy: { endsAt: "asc" },
				skip: (query.page - 1) * query.limit,
				take: query.limit,
				include: {
					seller: { select: { id: true, username: true, avatarUrl: true, publicAvatarVisible: true, level: true } },
					cardInstance: { include: { definition: { include: { article: true } } } },
					_count: { select: { bids: true } },
				},
			}),
			prisma.auction.count({ where }),
		]);
		const publicItems = items.map(({ seller, ...auction }) => {
			const { publicAvatarVisible, ...publicSeller } = seller;
			return {
				...auction,
				seller: { ...publicSeller, avatarUrl: publicAvatarVisible ? publicSeller.avatarUrl : null },
			};
		});
		return jsonSafe({ items: publicItems, total, page: query.page, pages: Math.ceil(total / query.limit) });
	});

	app.get("/market/sellable", async (request) => {
		const user = await requireUser(request);
		const query = z
			.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(48).default(24) })
			.parse(request.query);
		const offset = (query.page - 1) * query.limit;
		const [pageRows, totalRows] = await Promise.all([
			prisma.$queryRaw<Array<{ cardDefinitionId: string; count: bigint }>>`
				SELECT "cardDefinitionId", COUNT(*)::bigint AS count
				FROM "CardInstance"
				WHERE "ownerId" = ${user.id}::uuid AND "status" = 'AVAILABLE'
				GROUP BY "cardDefinitionId"
				ORDER BY COUNT(*) DESC, "cardDefinitionId" ASC
				LIMIT ${query.limit} OFFSET ${offset}
			`,
			prisma.$queryRaw<Array<{ count: bigint }>>`
				SELECT COUNT(DISTINCT "cardDefinitionId")::bigint AS count
				FROM "CardInstance"
				WHERE "ownerId" = ${user.id}::uuid AND "status" = 'AVAILABLE'
			`,
		]);
		const total = Number(totalRows[0]?.count ?? 0n);
		const definitionIds = pageRows.map((row) => row.cardDefinitionId);
		const definitions = await prisma.cardDefinition.findMany({
			where: { id: { in: definitionIds } },
			select: {
				id: true,
				rarity: true,
				attack: true,
				defense: true,
				power: true,
				baseValue: true,
				marketValue: true,
				imageOverrideUrl: true,
				article: { select: { id: true, title: true, description: true, imageUrl: true, url: true, tags: true, avgDailyViews90d: true, avgDailyViews365d: true } },
				instances: {
					where: { ownerId: user.id, status: "AVAILABLE" },
					orderBy: [{ mintedAt: "asc" }, { id: "asc" }],
					take: 20,
					select: { id: true, serialNumber: true },
				},
			},
		});
		const definitionMap = new Map(
			definitions.map(({ instances, ...definition }) => [definition.id, { definition, instances }] as const),
		);
		return jsonSafe({
			items: pageRows.flatMap((row) => {
				const entry = definitionMap.get(row.cardDefinitionId);
				if (!entry) return [];
				return [{ definition: entry.definition, count: Number(row.count), instances: entry.instances }];
			}),
			total,
			page: query.page,
			pages: Math.ceil(total / query.limit),
		});
	});

	app.post("/market/auctions", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (request) => {
		const user = await requireUser(request);
		const input = z
			.object({ cardInstanceId: z.string().uuid(), startingPrice: z.coerce.bigint().positive(), durationMinutes: z.coerce.number().int().min(5).max(10080).default(1440) })
			.parse(request.body);
		const auction = await createAuction({ sellerId: user.id, ...input });
		const delay = Math.max(0, auction.endsAt.getTime() - Date.now());
		await getAuctionQueue().add(
			"settle",
			{ auctionId: auction.id },
			{ jobId: jobKey("settle", `${auction.id}:${auction.endsAt.getTime()}`), delay, removeOnComplete: 1000, removeOnFail: 5000 }
		);
		return jsonSafe(auction);
	});

	app.post("/market/auctions/batch", async (request) => {
		const user = await requireUser(request);
		const input = z
			.object({
				cardInstanceIds: z.array(z.string().uuid()).min(1).max(20),
				startingPrice: z.coerce.bigint().positive(),
				durationMinutes: z.coerce.number().int().min(5).max(10080).default(1440),
			})
			.parse(request.body);
		const auctions = await createAuctionsBatch({ sellerId: user.id, ...input });
		await Promise.all(
			auctions.map((auction) =>
				getAuctionQueue().add(
					"settle",
					{ auctionId: auction.id },
					{ jobId: jobKey("settle", `${auction.id}:${auction.endsAt.getTime()}`), delay: Math.max(0, auction.endsAt.getTime() - Date.now()), removeOnComplete: 1000, removeOnFail: 5000 }
				)
			)
		);
		return jsonSafe({ items: auctions, count: auctions.length });
	});

	app.post("/market/auctions/:id/bids", { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const { amount } = z.object({ amount: z.coerce.bigint().positive() }).parse(request.body);
		const rawKey = request.headers["idempotency-key"];
		const idempotencyKey = z
			.string()
			.uuid()
			.parse(Array.isArray(rawKey) ? rawKey[0] : rawKey);
		const config = await getRuntimeGameConfig();
		const bid = await placeBid({
			auctionId: id,
			bidderId: user.id,
			amount,
			idempotencyKey,
			antiSnipeWindowSeconds: config.auctionAntiSnipeWindowSeconds,
			antiSnipeExtensionSeconds: config.auctionAntiSnipeExtensionSeconds,
		});
		const auction = await prisma.auction.findUniqueOrThrow({ where: { id } });
		await getAuctionQueue().add(
			"settle",
			{ auctionId: id },
			{ jobId: jobKey("settle", `${id}:${auction.endsAt.getTime()}`), delay: Math.max(0, auction.endsAt.getTime() - Date.now()), removeOnComplete: 1000, removeOnFail: 5000 }
		);
		return jsonSafe(bid);
	});
}
