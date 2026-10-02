import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { jsonSafe } from "../lib/json.js";
import { RATE_LIMITS } from "../lib/rate-limit.js";
import { requireUser } from "../services/auth.service.js";
import { getPackBalance } from "../services/pack.service.js";
import { buildSignedCollectionExport, COLLECTION_EXPORT_SCHEMA, getCollectionIssuerDocument, verifyPortableCollectionImport } from "../services/collection-export.service.js";
import { getPushPublicKey, sendPushNotification } from "../services/push.service.js";

export async function profileRoutes(app: FastifyInstance) {
	app.get("/.well-known/wikicard-issuer.json", async (_request, reply) => {
		reply.header("Access-Control-Allow-Origin", "*");
		reply.header("Cache-Control", "public, max-age=300");
		return getCollectionIssuerDocument();
	});

	app.get("/.well-known/wikicard-collection-schema.json", async (_request, reply) => {
		reply.header("Access-Control-Allow-Origin", "*");
		reply.header("Cache-Control", "public, max-age=3600");
		return COLLECTION_EXPORT_SCHEMA;
	});

	app.get("/me/collection/export", { config: { rateLimit: RATE_LIMITS.collectionExport } }, async (request, reply) => {
		const user = await requireUser(request);
		const exported = await buildSignedCollectionExport(user.id);
		reply.header("Cache-Control", "no-store");
		reply.header("Content-Disposition", `attachment; filename="wikicard-collection-${user.id}.json"`);
		return exported;
	});

	app.get("/collection/export", { config: { rateLimit: RATE_LIMITS.collectionExport } }, async (request, reply) => {
		const user = await requireUser(request);
		const exported = await buildSignedCollectionExport(user.id);
		reply.header("Cache-Control", "no-store");
		reply.header("Content-Disposition", `attachment; filename="wikicard-collection-${user.id}.json"`);
		return exported;
	});

	app.post("/me/collection/import/verify", { bodyLimit: 8 * 1024 * 1024, config: { rateLimit: RATE_LIMITS.collectionImport } }, async (request) => {
		await requireUser(request);
		return verifyPortableCollectionImport(request.body);
	});

	app.get("/home", { config: { rateLimit: RATE_LIMITS.heavyRead } }, async (request) => {
		const auth = await requireUser(request);
		const [user, packs, quests, recentCards, auctions, notifications] = await Promise.all([
			prisma.user.findUniqueOrThrow({ where: { id: auth.id }, omit: { passwordHash: true }, include: { wallet: true, guildMemberships: { include: { guild: true } } } }),
			getPackBalance(auth.id),
			prisma.questProgress.findMany({
				where: { userId: auth.id, status: { in: ["ACTIVE", "COMPLETED"] } },
				take: 5,
				orderBy: { updatedAt: "desc" },
				include: { quest: true },
			}),
			prisma.cardInstance.findMany({ where: { ownerId: auth.id, recycledAt: null }, take: 6, orderBy: { mintedAt: "desc" }, include: { definition: { include: { article: true } } } }),
			prisma.auction.findMany({
				where: { status: "ACTIVE", endsAt: { gt: new Date() } },
				take: 5,
				orderBy: [{ currentPrice: "desc" }, { endsAt: "asc" }],
				include: { cardInstance: { include: { definition: { include: { article: true } } } } },
			}),
			prisma.notification.findMany({ where: { userId: auth.id, readAt: null }, take: 8, orderBy: { createdAt: "desc" } }),
		]);
		const aggregate = await prisma.cardInstance.aggregate({ where: { ownerId: auth.id, recycledAt: null }, _count: { id: true } });
		const distinct = await prisma.cardInstance.groupBy({ by: ["cardDefinitionId"], where: { ownerId: auth.id, recycledAt: null }, _count: true });
		return jsonSafe({ user, packs, quests, recentCards, auctions, notifications, collection: { totalCopies: aggregate._count.id, discovered: distinct.length } });
	});

	app.get("/user/:username", { config: { rateLimit: RATE_LIMITS.heavyRead } }, async (request) => {
		await requireUser(request);
		const { username } = z.object({ username: z.string().min(3).max(24) }).parse(request.params);
		const user = await prisma.user.findFirstOrThrow({
			where: { username: { equals: username, mode: "insensitive" }, status: "ACTIVE" },
			select: {
				id: true,
				username: true,
				avatarUrl: true,
				publicAvatarVisible: true,
				role: true,
				level: true,
				xp: true,
				wins: true,
				losses: true,
				createdAt: true,
				guildMemberships: { select: { role: true, guild: { select: { id: true, name: true, tag: true, logoUrl: true, level: true } } } },
				showcaseSlots: {
					orderBy: { slot: "asc" },
					select: {
						id: true,
						slot: true,
						cardInstance: {
							select: {
								id: true,
								serialNumber: true,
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
						},
					},
				},
			},
		});
		const [copies, distinct] = await Promise.all([
			prisma.cardInstance.count({ where: { ownerId: user.id, recycledAt: null } }),
			prisma.cardInstance.groupBy({ by: ["cardDefinitionId"], where: { ownerId: user.id, recycledAt: null }, _count: true }),
		]);
		const { showcaseSlots, publicAvatarVisible, ...publicUser } = user;
		return jsonSafe({
			...publicUser,
			avatarUrl: publicAvatarVisible ? publicUser.avatarUrl : null,
			collection: { copies, discovered: distinct.length },
			showcase: showcaseSlots,
			winRatio: user.wins + user.losses === 0 ? 0 : user.wins / (user.wins + user.losses),
		});
	});

	app.get("/push/config", async (request) => {
		await requireUser(request);
		return { publicKey: await getPushPublicKey() };
	});

	app.post("/push/subscriptions", { config: { rateLimit: RATE_LIMITS.pushWrite } }, async (request, reply) => {
		const user = await requireUser(request);
		const input = z
			.object({
				endpoint: z.string().url().max(4096),
				keys: z.object({
					p256dh: z.string().min(16).max(512),
					auth: z.string().min(8).max(256),
				}),
			})
			.parse(request.body);
		await prisma.pushSubscription.upsert({
			where: { endpoint: input.endpoint },
			update: { userId: user.id, p256dh: input.keys.p256dh, auth: input.keys.auth },
			create: { userId: user.id, endpoint: input.endpoint, p256dh: input.keys.p256dh, auth: input.keys.auth },
		});
		void sendPushNotification(user.id, {
			title: "Notifications activées",
			body: "WikiCard pourra maintenant vous prévenir même lorsque l’application est fermée.",
			url: "/play",
			tag: "wikicard-push-enabled",
		}).catch(() => undefined);
		return reply.code(201).send({ ok: true });
	});

	app.delete("/push/subscriptions", { config: { rateLimit: RATE_LIMITS.pushWrite } }, async (request) => {
		const user = await requireUser(request);
		const { endpoint } = z.object({ endpoint: z.string().url().max(4096) }).parse(request.body);
		await prisma.pushSubscription.deleteMany({ where: { userId: user.id, endpoint } });
		return { ok: true };
	});

	app.get("/notifications", async (request) => {
		const user = await requireUser(request);
		return prisma.notification.findMany({ where: { userId: user.id, readAt: null }, orderBy: { createdAt: "desc" }, take: 100 });
	});

	app.get("/notifications/unread-count", async (request) => {
		const user = await requireUser(request);
		return { count: await prisma.notification.count({ where: { userId: user.id, readAt: null } }) };
	});

	app.post("/notifications/read-all", { config: { rateLimit: RATE_LIMITS.notificationWrite } }, async (request) => {
		const user = await requireUser(request);
		const result = await prisma.notification.deleteMany({ where: { userId: user.id } });
		return { ok: true, count: result.count };
	});

	app.post("/notifications/:id/read", { config: { rateLimit: RATE_LIMITS.notificationWrite } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		await prisma.notification.deleteMany({ where: { id, userId: user.id } });
		return { ok: true };
	});
}
