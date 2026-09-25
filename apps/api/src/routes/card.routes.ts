import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { jsonSafe } from "../lib/json.js";
import { requireUser } from "../services/auth.service.js";
import { recycleCard } from "../services/card-recycle.service.js";

const rarity = z.enum(["BASIC", "COMMON", "ULTRA_COMMON", "RARE", "ULTRA_RARE", "LEGENDARY", "MYTHIC"]);

export async function cardRoutes(app: FastifyInstance) {
	app.get("/collection/instances", async (request) => {
		const user = await requireUser(request);
		const query = z
			.object({
				page: z.coerce.number().int().min(1).default(1),
				limit: z.coerce.number().int().min(1).max(100).default(40),
				usable: z.enum(["true"]).optional(),
				deckId: z.string().uuid().optional(),
				q: z.string().trim().max(120).optional(),
				rarity: rarity.optional(),
				minPower: z.coerce.number().int().min(0).max(10000).optional(),
				minAttack: z.coerce.number().int().min(0).max(10000).optional(),
				minDefense: z.coerce.number().int().min(0).max(10000).optional(),
				sort: z.enum(["recent", "power", "attack", "defense", "rarity", "name"]).default("recent"),
			})
			.parse(request.query);

		let currentDeckCardIds: string[] = [];
		if (query.deckId) {
			const deck = await prisma.deck.findFirst({
				where: { id: query.deckId, userId: user.id },
				select: { cards: { select: { cardInstanceId: true } } },
			});
			if (!deck) throw Object.assign(new Error("Deck not found"), { statusCode: 404 });
			currentDeckCardIds = deck.cards.map((card) => card.cardInstanceId);
		}

		const definition: Prisma.CardDefinitionWhereInput = {
			...(query.rarity ? { rarity: query.rarity } : {}),
			...(query.minPower !== undefined ? { power: { gte: query.minPower } } : {}),
			...(query.minAttack !== undefined ? { attack: { gte: query.minAttack } } : {}),
			...(query.minDefense !== undefined ? { defense: { gte: query.minDefense } } : {}),
			...(query.q
				? {
						article: {
							OR: [
								{ title: { contains: query.q, mode: "insensitive" } },
								{ description: { contains: query.q, mode: "insensitive" } },
							],
						},
					}
				: {}),
		};

		const where: Prisma.CardInstanceWhereInput = {
			ownerId: user.id,
			definition,
			...(query.usable === "true"
				? currentDeckCardIds.length
					? { OR: [{ status: "AVAILABLE" }, { id: { in: currentDeckCardIds } }] }
					: { status: "AVAILABLE" }
				: {}),
		};

		const orderBy: Prisma.CardInstanceOrderByWithRelationInput[] =
			query.sort === "power"
				? [{ definition: { power: "desc" } }, { mintedAt: "desc" }, { id: "asc" }]
				: query.sort === "attack"
					? [{ definition: { attack: "desc" } }, { mintedAt: "desc" }, { id: "asc" }]
					: query.sort === "defense"
						? [{ definition: { defense: "desc" } }, { mintedAt: "desc" }, { id: "asc" }]
						: query.sort === "rarity"
							? [{ definition: { rarityScore: "desc" } }, { mintedAt: "desc" }, { id: "asc" }]
							: query.sort === "name"
								? [{ definition: { article: { title: "asc" } } }, { id: "asc" }]
								: [{ mintedAt: "desc" }, { id: "asc" }];

		const [items, total] = await Promise.all([
			prisma.cardInstance.findMany({
				where,
				orderBy,
				skip: (query.page - 1) * query.limit,
				take: query.limit,
				select: {
					id: true,
					serialNumber: true,
					status: true,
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
							article: { select: { id: true, title: true, description: true, imageUrl: true, url: true, tags: true, avgDailyViews90d: true, avgDailyViews365d: true } },
						},
					},
				},
			}),
			prisma.cardInstance.count({ where }),
		]);
		return jsonSafe({ items, total, page: query.page, pages: Math.max(1, Math.ceil(total / query.limit)) });
	});
	app.get("/cards", async (request) => {
		const user = await requireUser(request);
		const query = z
			.object({
				q: z.string().max(120).optional(),
				rarity: rarity.optional(),
				owned: z.enum(["true", "false"]).optional(),
				category: z.string().max(100).optional(),
				minAttack: z.coerce.number().int().min(0).max(10000).optional(),
				minDefense: z.coerce.number().int().min(0).max(10000).optional(),
				sort: z.enum(["rarity", "attack", "defense", "value", "name"]).default("rarity"),
				page: z.coerce.number().int().min(1).default(1),
				limit: z.coerce.number().int().min(1).max(100).default(40),
			})
			.parse(request.query);
		const ownership = query.owned === "true" ? { some: { ownerId: user.id } } : query.owned === "false" ? { none: { ownerId: user.id } } : undefined;
		const orderBy: Record<string, "asc" | "desc"> =
			query.sort === "name"
				? { article: "asc" }
				: query.sort === "attack"
					? { attack: "desc" }
					: query.sort === "defense"
						? { defense: "desc" }
						: query.sort === "value"
							? { marketValue: "desc" }
							: { rarityScore: "desc" };
		const where: any = {
			active: true,
			...(query.rarity ? { rarity: query.rarity } : {}),
			...(query.minAttack !== undefined ? { attack: { gte: query.minAttack } } : {}),
			...(query.minDefense !== undefined ? { defense: { gte: query.minDefense } } : {}),
			...(ownership ? { instances: ownership } : {}),
			article: {
				...(query.q ? { title: { contains: query.q, mode: "insensitive" } } : {}),
				...(query.category ? { categories: { array_contains: [query.category] } } : {}),
			},
		};
		const [items, total] = await Promise.all([
			prisma.cardDefinition.findMany({
				where,
				skip: (query.page - 1) * query.limit,
				take: query.limit,
				orderBy: query.sort === "name" ? [{ article: { title: "asc" } }, { id: "asc" }] : [orderBy as any, { id: "asc" }],
				select: {
					id: true,
					rarity: true,
					...(user.role === "ADMIN" ? { rarityScore: true, rarityFactors: true } : {}),
					attack: true,
					defense: true,
					power: true,
					baseValue: true,
					marketValue: true,
					imageOverrideUrl: true,
					article: { select: { id: true, title: true, description: true, imageUrl: true, url: true, tags: true, avgDailyViews90d: true, avgDailyViews365d: true } },
					_count: { select: { instances: { where: { ownerId: user.id } } } },
				},
			}),
			prisma.cardDefinition.count({ where }),
		]);
		return jsonSafe({ items, total, page: query.page, pages: Math.ceil(total / query.limit) });
	});

	app.get("/cards/:id", async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const card = await prisma.cardDefinition.findUniqueOrThrow({
			where: { id },
			select: {
				id: true,
				rarity: true,
				...(user.role === "ADMIN" ? { rarityScore: true, rarityFactors: true } : {}),
				attack: true,
				defense: true,
				power: true,
				baseValue: true,
				marketValue: true,
				imageOverrideUrl: true,
				article: true,
				instances: { where: { ownerId: user.id }, select: { id: true, serialNumber: true, status: true, favorite: true, mintedAt: true } },
			},
		});
		return jsonSafe(card);
	});

	app.patch("/collection/:instanceId", async (request) => {
		const user = await requireUser(request);
		const { instanceId } = z.object({ instanceId: z.string().uuid() }).parse(request.params);
		const body = z.object({ favorite: z.boolean().optional() }).parse(request.body);
		const instance = await prisma.cardInstance.findUniqueOrThrow({ where: { id: instanceId } });
		if (instance.ownerId !== user.id) throw Object.assign(new Error("Card does not belong to you"), { statusCode: 403 });
		const data = body.favorite === undefined ? {} : { favorite: body.favorite };
		return prisma.cardInstance.update({ where: { id: instanceId }, data });
	});


	app.post("/collection/:instanceId/recycle", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (request) => {
		const user = await requireUser(request);
		const { instanceId } = z.object({ instanceId: z.string().uuid() }).parse(request.params);
		const rawKey = request.headers["idempotency-key"];
		const idempotencyKey = z
			.string()
			.uuid()
			.parse(Array.isArray(rawKey) ? rawKey[0] : rawKey);
		return jsonSafe(await recycleCard({ userId: user.id, cardInstanceId: instanceId, idempotencyKey }));
	});
}
