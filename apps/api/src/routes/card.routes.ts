import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { authenticatedRateLimitKey, RATE_LIMITS } from "../lib/rate-limit.js";
import { jsonSafe } from "../lib/json.js";
import { requireUser } from "../services/auth.service.js";
import { getRecyclePreview, recycleCard, recycleCardsBulk } from "../services/card-recycle.service.js";
import { getServerSalePreview, getServerSaleState, sellCardToServer, sellCardsToServerBulk } from "../services/card-server-sale.service.js";
import { getCachedLibraryPage, getLibrarySummary, libraryPageCacheSegment } from "../services/catalog-cache.service.js";

const rarity = z.enum(["BASIC", "COMMON", "ULTRA_COMMON", "RARE", "ULTRA_RARE", "LEGENDARY", "MYTHIC"]);

export async function cardRoutes(app: FastifyInstance) {
	app.get("/collection/instances", { config: { rateLimit: RATE_LIMITS.heavyRead } }, async (request) => {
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
							OR: [{ title: { contains: query.q, mode: "insensitive" } }, { description: { contains: query.q, mode: "insensitive" } }],
						},
					}
				: {}),
		};

		const where: Prisma.CardInstanceWhereInput = {
			ownerId: user.id,
			recycledAt: null,
			definition,
			...(query.usable === "true" ? (currentDeckCardIds.length ? { OR: [{ status: "AVAILABLE" }, { id: { in: currentDeckCardIds } }] } : { status: "AVAILABLE" }) : {}),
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
							article: {
								select: { id: true, title: true, description: true, imageUrl: true, url: true, tags: true, avgDailyViews90d: true, avgDailyViews365d: true },
							},
						},
					},
				},
			}),
			prisma.cardInstance.count({ where }),
		]);
		return jsonSafe({ items, total, page: query.page, pages: Math.max(1, Math.ceil(total / query.limit)), viewerId: user.id });
	});
	app.get("/cards/library-summary", async (request) => {
		await requireUser(request);
		return getLibrarySummary();
	});

	app.get("/cards", { config: { rateLimit: RATE_LIMITS.heavyRead } }, async (request) => {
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
				direction: z.enum(["asc", "desc"]).default("desc"),
				page: z.coerce.number().int().min(1).default(1),
				limit: z.coerce.number().int().min(1).max(100).default(40),
			})
			.parse(request.query);

		const ownedInstanceWhere = { ownerId: user.id, recycledAt: null } satisfies Prisma.CardInstanceWhereInput;
		const ownership = query.owned === "false" ? { none: ownedInstanceWhere } : undefined;
		const orderBy: Record<string, "asc" | "desc"> =
			query.sort === "name"
				? { article: query.direction }
				: query.sort === "attack"
					? { attack: query.direction }
					: query.sort === "defense"
						? { defense: query.direction }
						: query.sort === "value"
							? { marketValue: query.direction }
							: { rarityScore: query.direction };

		const baseWhere: Prisma.CardDefinitionWhereInput = {
			active: true,
			...(query.rarity ? { rarity: query.rarity } : {}),
			...(query.minAttack !== undefined ? { attack: { gte: query.minAttack } } : {}),
			...(query.minDefense !== undefined ? { defense: { gte: query.minDefense } } : {}),
			article: {
				...(query.q ? { title: { contains: query.q, mode: "insensitive" as const } } : {}),
				...(query.category ? { categories: { array_contains: [query.category] } } : {}),
			},
		};

		const staticSelect = {
			id: true,
			rarity: true,
			...(user.role === "ADMIN" ? { rarityScore: true, rarityFactors: true } : {}),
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
		} satisfies Prisma.CardDefinitionSelect;

		const definitionOrderBy =
			query.sort === "name"
				? [{ article: { title: query.direction } }, { id: "asc" as const }]
				: [orderBy as Prisma.CardDefinitionOrderByWithRelationInput, { id: "asc" as const }];

		if (query.owned === "true") {
			type OwnedDefinitionPageRow = { id: string; ownedCount: bigint; total: bigint };
			type OwnedDefinitionTotalRow = { total: bigint };

			const offset = (query.page - 1) * query.limit;
			const articleJoin =
				query.sort === "name" || query.q || query.category
					? Prisma.sql`JOIN "WikipediaArticle" article ON article."id" = definition."wikipediaArticleId"`
					: Prisma.empty;
			const rarityFilter = query.rarity ? Prisma.sql`AND definition."rarity" = ${query.rarity}::"Rarity"` : Prisma.empty;
			const minAttackFilter =
				query.minAttack !== undefined ? Prisma.sql`AND definition."attack" >= ${query.minAttack}::int` : Prisma.empty;
			const minDefenseFilter =
				query.minDefense !== undefined ? Prisma.sql`AND definition."defense" >= ${query.minDefense}::int` : Prisma.empty;
			const titleFilter = query.q ? Prisma.sql`AND article."title" ILIKE ${`%${query.q}%`}::text` : Prisma.empty;
			const categoryFilter = query.category
				? Prisma.sql`AND COALESCE(article."categories", '[]'::jsonb) @> jsonb_build_array(${query.category}::text)`
				: Prisma.empty;
			const orderColumn =
				query.sort === "name"
					? Prisma.sql`article."title"`
					: query.sort === "attack"
						? Prisma.sql`definition."attack"`
						: query.sort === "defense"
							? Prisma.sql`definition."defense"`
							: query.sort === "value"
								? Prisma.sql`definition."marketValue"`
								: Prisma.sql`definition."rarityScore"`;
			const direction = query.direction === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
			const ownedCte = Prisma.sql`
				WITH owned AS (
					SELECT instance."cardDefinitionId", COUNT(*)::bigint AS "ownedCount"
					FROM "CardInstance" instance
					WHERE instance."ownerId" = ${user.id}::uuid
						AND instance."recycledAt" IS NULL
					GROUP BY instance."cardDefinitionId"
				)`;
			const joinsAndFilters = Prisma.sql`
				FROM owned
				JOIN "CardDefinition" definition ON definition."id" = owned."cardDefinitionId"
				${articleJoin}
				WHERE definition."active" = true
				${rarityFilter}
				${minAttackFilter}
				${minDefenseFilter}
				${titleFilter}
				${categoryFilter}`;

			const pageRows = await prisma.$queryRaw<OwnedDefinitionPageRow[]>(
				Prisma.sql`
					${ownedCte}
					SELECT definition."id", owned."ownedCount", COUNT(*) OVER()::bigint AS "total"
					${joinsAndFilters}
					ORDER BY ${orderColumn} ${direction}, definition."id" ASC
					LIMIT ${query.limit}
					OFFSET ${offset}
				`
			);

			let total = Number(pageRows[0]?.total ?? 0n);
			if (!pageRows.length && query.page > 1) {
				const totalRows = await prisma.$queryRaw<OwnedDefinitionTotalRow[]>(
					Prisma.sql`
						${ownedCte}
						SELECT COUNT(*)::bigint AS "total"
						${joinsAndFilters}
					`
				);
				total = Number(totalRows[0]?.total ?? 0n);
			}

			const ids = pageRows.map((row) => row.id);
			const definitions = ids.length
				? await prisma.cardDefinition.findMany({
						where: { id: { in: ids } },
						select: staticSelect,
					})
				: [];
			const definitionsById = new Map(definitions.map((definition) => [definition.id, definition]));
			const items = pageRows.flatMap((row) => {
				const definition = definitionsById.get(row.id);
				return definition ? [{ ...definition, _count: { instances: Number(row.ownedCount) } }] : [];
			});

			return jsonSafe({ items, total, page: query.page, pages: Math.max(1, Math.ceil(total / query.limit)), viewerId: user.id });
		}

		// The unowned library view is identical for every player except for the
		// tiny ownership badge. Cache only the shared definition page, then add
		// ownership counts from the indexed (ownerId, cardDefinitionId) relation.
		if (!ownership) {
			const useSummaryTotal = !query.q && !query.category && query.minAttack === undefined && query.minDefense === undefined;
			const loadStaticPage = async () => {
				const [items, total] = await Promise.all([
					prisma.cardDefinition.findMany({
						where: baseWhere,
						skip: (query.page - 1) * query.limit,
						take: query.limit,
						orderBy: definitionOrderBy,
						select: staticSelect,
					}),
					useSummaryTotal
						? getLibrarySummary().then((summary) => (query.rarity ? summary.byRarity[query.rarity] : summary.total))
						: prisma.cardDefinition.count({ where: baseWhere }),
				]);
				return jsonSafe({ items, total, page: query.page, pages: Math.max(1, Math.ceil(total / query.limit)) });
			};

			const cacheSegment = libraryPageCacheSegment({
				rarity: query.rarity,
				sort: query.sort,
				direction: query.direction,
				page: query.page,
				limit: query.limit,
				admin: user.role === "ADMIN",
				q: query.q,
				category: query.category,
				minAttack: query.minAttack,
				minDefense: query.minDefense,
				owned: query.owned,
			});
			const pageData = await getCachedLibraryPage(cacheSegment, loadStaticPage);
			const definitionIds = pageData.items.map((item) => item.id);
			const ownedRows = definitionIds.length
				? await prisma.cardInstance.groupBy({
						by: ["cardDefinitionId"],
						where: { ownerId: user.id, recycledAt: null, cardDefinitionId: { in: definitionIds } },
						_count: { _all: true },
					})
				: [];
			const ownedCounts = new Map(ownedRows.map((row) => [row.cardDefinitionId, row._count._all]));

			return {
				...pageData,
				viewerId: user.id,
				items: pageData.items.map((item) => ({ ...item, _count: { instances: ownedCounts.get(item.id) ?? 0 } })),
			};
		}

		const where: Prisma.CardDefinitionWhereInput = { ...baseWhere, instances: ownership };
		const [items, total] = await Promise.all([
			prisma.cardDefinition.findMany({
				where,
				skip: (query.page - 1) * query.limit,
				take: query.limit,
				orderBy: definitionOrderBy,
				select: {
					...staticSelect,
					_count: { select: { instances: { where: ownedInstanceWhere } } },
				},
			}),
			prisma.cardDefinition.count({ where }),
		]);
		return jsonSafe({ items, total, page: query.page, pages: Math.max(1, Math.ceil(total / query.limit)) });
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
				instances: { where: { ownerId: user.id, recycledAt: null }, select: { id: true, serialNumber: true, status: true, favorite: true, mintedAt: true } },
			},
		});
		return jsonSafe(card);
	});

	app.patch("/collection/:instanceId", { config: { rateLimit: RATE_LIMITS.profileWrite } }, async (request) => {
		const user = await requireUser(request);
		const { instanceId } = z.object({ instanceId: z.string().uuid() }).parse(request.params);
		const body = z.object({ favorite: z.boolean().optional() }).parse(request.body);
		const instance = await prisma.cardInstance.findUniqueOrThrow({ where: { id: instanceId } });
		if (instance.ownerId !== user.id || instance.recycledAt) throw Object.assign(new Error("Card does not belong to you"), { statusCode: 403 });
		const data = body.favorite === undefined ? {} : { favorite: body.favorite };
		return prisma.cardInstance.update({ where: { id: instanceId }, data });
	});

	app.get("/collection/server-sale", async (request) => {
		await requireUser(request);
		return getServerSaleState();
	});

	app.get("/collection/server-sale/preview/:definitionId", { config: { rateLimit: { max: 180, timeWindow: "1 minute", groupId: "collection-preview", keyGenerator: authenticatedRateLimitKey } } }, async (request) => {
		const user = await requireUser(request);
		const { definitionId } = z.object({ definitionId: z.string().uuid() }).parse(request.params);
		return jsonSafe(await getServerSalePreview({ userId: user.id, cardDefinitionId: definitionId }));
	});

	app.post("/collection/server-sale/bulk", { config: { rateLimit: { max: 24, timeWindow: "1 minute", groupId: "collection-bulk-write", keyGenerator: authenticatedRateLimitKey } } }, async (request) => {
		const user = await requireUser(request);
		const { definitionIds } = z.object({ definitionIds: z.array(z.string().uuid()).min(1).max(50) }).parse(request.body);
		const rawKey = request.headers["idempotency-key"];
		const idempotencyKey = z
			.string()
			.uuid()
			.parse(Array.isArray(rawKey) ? rawKey[0] : rawKey);
		return jsonSafe(await sellCardsToServerBulk({ userId: user.id, cardDefinitionIds: definitionIds, idempotencyKey }));
	});

	app.post("/collection/:instanceId/server-sale", { config: { rateLimit: { max: 90, timeWindow: "1 minute", groupId: "collection-single-write", keyGenerator: authenticatedRateLimitKey } } }, async (request) => {
		const user = await requireUser(request);
		const { instanceId } = z.object({ instanceId: z.string().uuid() }).parse(request.params);
		const { expectedPayout, expectedMarketValue } = z
			.object({
				expectedPayout: z.string().regex(/^[1-9]\d{0,18}$/),
				expectedMarketValue: z.string().regex(/^\d{1,19}$/),
			})
			.parse(request.body);
		const rawKey = request.headers["idempotency-key"];
		const idempotencyKey = z
			.string()
			.uuid()
			.parse(Array.isArray(rawKey) ? rawKey[0] : rawKey);
		return jsonSafe(
			await sellCardToServer({
				userId: user.id,
				cardInstanceId: instanceId,
				expectedPayout: BigInt(expectedPayout),
				expectedMarketValue: BigInt(expectedMarketValue),
				idempotencyKey,
			})
		);
	});

	app.get("/collection/recycle-preview/:definitionId", { config: { rateLimit: { max: 180, timeWindow: "1 minute", groupId: "collection-preview", keyGenerator: authenticatedRateLimitKey } } }, async (request) => {
		const user = await requireUser(request);
		const { definitionId } = z.object({ definitionId: z.string().uuid() }).parse(request.params);
		return jsonSafe(await getRecyclePreview({ userId: user.id, cardDefinitionId: definitionId }));
	});

	app.post("/collection/recycle/bulk", { config: { rateLimit: { max: 24, timeWindow: "1 minute", groupId: "collection-bulk-write", keyGenerator: authenticatedRateLimitKey } } }, async (request) => {
		const user = await requireUser(request);
		const { definitionIds } = z.object({ definitionIds: z.array(z.string().uuid()).min(1).max(50) }).parse(request.body);
		const rawKey = request.headers["idempotency-key"];
		const idempotencyKey = z
			.string()
			.uuid()
			.parse(Array.isArray(rawKey) ? rawKey[0] : rawKey);
		return jsonSafe(await recycleCardsBulk({ userId: user.id, cardDefinitionIds: definitionIds, idempotencyKey }));
	});

	app.post("/collection/:instanceId/recycle", { config: { rateLimit: { max: 90, timeWindow: "1 minute", groupId: "collection-single-write", keyGenerator: authenticatedRateLimitKey } } }, async (request) => {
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
