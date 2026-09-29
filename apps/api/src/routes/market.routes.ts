import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { RATE_LIMITS } from "../lib/rate-limit.js";
import { getAuctionQueue, jobKey } from "../lib/queues.js";
import { jsonSafe } from "../lib/json.js";
import { requireUser } from "../services/auth.service.js";
import { getRuntimeGameConfig } from "../services/config.service.js";
import { createAuction, createAuctionsBatch, placeBid } from "../services/market.service.js";

export async function marketRoutes(app: FastifyInstance) {
	app.get("/market", { config: { rateLimit: RATE_LIMITS.heavyRead } }, async (request) => {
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
					bids: {
						orderBy: { createdAt: "desc" },
						take: 5,
						select: {
							id: true,
							amount: true,
							createdAt: true,
							bidder: { select: { id: true, username: true, avatarUrl: true, publicAvatarVisible: true } },
						},
					},
					_count: { select: { bids: true } },
				},
			}),
			prisma.auction.count({ where }),
		]);
		const publicItems = items.map(({ seller, bids, ...auction }) => {
			const { publicAvatarVisible, ...publicSeller } = seller;
			return {
				...auction,
				seller: { ...publicSeller, avatarUrl: publicAvatarVisible ? publicSeller.avatarUrl : null },
				bids: bids.map(({ bidder, ...bid }) => {
					const { publicAvatarVisible: publicBidderAvatarVisible, ...publicBidder } = bidder;
					return {
						...bid,
						bidder: { ...publicBidder, avatarUrl: publicBidderAvatarVisible ? publicBidder.avatarUrl : null },
					};
				}),
			};
		});
		return jsonSafe({ items: publicItems, total, page: query.page, pages: Math.ceil(total / query.limit) });
	});

	app.get("/market/sellable", { config: { rateLimit: RATE_LIMITS.heavyRead } }, async (request) => {
		const user = await requireUser(request);
		const query = z
			.object({
				q: z.string().trim().max(120).default(""),
				rarity: z.enum(["BASIC", "COMMON", "ULTRA_COMMON", "RARE", "ULTRA_RARE", "LEGENDARY", "MYTHIC"]).optional(),
				sort: z.enum(["rarity", "name", "value", "attack", "defense", "power"]).default("rarity"),
				direction: z.enum(["asc", "desc"]).default("desc"),
				page: z.coerce.number().int().min(1).default(1),
				limit: z.coerce.number().int().min(1).max(48).default(24),
			})
			.parse(request.query);
		const available = { ownerId: user.id, status: "AVAILABLE" as const };
		const where: Prisma.CardDefinitionWhereInput = {
			instances: { some: available },
			...(query.rarity ? { rarity: query.rarity } : {}),
			...(query.q ? { article: { title: { contains: query.q, mode: "insensitive" } } } : {}),
		};
		const sortFields: Record<typeof query.sort, Prisma.CardDefinitionOrderByWithRelationInput> = {
			rarity: { rarity: query.direction },
			name: { article: { title: query.direction } },
			value: { marketValue: query.direction },
			attack: { attack: query.direction },
			defense: { defense: query.direction },
			power: { power: query.direction },
		};
		const [definitions, total] = await Promise.all([
			prisma.cardDefinition.findMany({
				where,
				orderBy: [sortFields[query.sort], { id: "asc" }],
				skip: (query.page - 1) * query.limit,
				take: query.limit,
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
					_count: { select: { instances: { where: available } } },
					instances: {
						where: available,
						orderBy: [{ mintedAt: "asc" }, { id: "asc" }],
						take: 20,
						select: { id: true, serialNumber: true },
					},
				},
			}),
			prisma.cardDefinition.count({ where }),
		]);
		return jsonSafe({
			items: definitions.map(({ instances, _count, ...definition }) => ({ definition, count: _count.instances, instances })),
			total,
			page: query.page,
			pages: Math.ceil(total / query.limit),
		});
	});

	app.post("/market/auctions", { config: { rateLimit: RATE_LIMITS.marketWrite } }, async (request) => {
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

	app.post("/market/auctions/batch", { config: { rateLimit: { ...RATE_LIMITS.marketWrite, max: 20, groupId: "market-batch" } } }, async (request) => {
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
					{
						jobId: jobKey("settle", `${auction.id}:${auction.endsAt.getTime()}`),
						delay: Math.max(0, auction.endsAt.getTime() - Date.now()),
						removeOnComplete: 1000,
						removeOnFail: 5000,
					}
				)
			)
		);
		return jsonSafe({ items: auctions, count: auctions.length });
	});

	app.post("/market/auctions/:id/bids", { config: { rateLimit: RATE_LIMITS.marketBid } }, async (request) => {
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
