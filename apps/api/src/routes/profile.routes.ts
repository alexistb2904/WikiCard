import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { jsonSafe } from "../lib/json.js";
import { requireUser } from "../services/auth.service.js";
import { getCollectionCounts } from "../services/collection.service.js";
import { getPackBalance } from "../services/pack.service.js";

const profileCardDefinitionSelect = {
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
} as const;

export async function profileRoutes(app: FastifyInstance) {
	app.get("/home", async (request) => {
		const auth = await requireUser(request);
		const [user, packs, quests, recentCards, auctions, notifications, collection] = await Promise.all([
			prisma.user.findUniqueOrThrow({ where: { id: auth.id }, omit: { passwordHash: true }, include: { wallet: true, guildMemberships: { include: { guild: true } } } }),
			getPackBalance(auth.id),
			prisma.questProgress.findMany({
				where: { userId: auth.id, status: { in: ["ACTIVE", "COMPLETED"] } },
				take: 5,
				orderBy: { updatedAt: "desc" },
				include: { quest: true },
			}),
			prisma.cardInstance.findMany({ where: { ownerId: auth.id }, take: 6, orderBy: { mintedAt: "desc" }, include: { definition: { select: profileCardDefinitionSelect } } }),
			prisma.auction.findMany({
				where: { status: "ACTIVE", endsAt: { gt: new Date() } },
				take: 5,
				orderBy: [{ currentPrice: "desc" }, { endsAt: "asc" }],
				include: { cardInstance: { include: { definition: { include: { article: true } } } } },
			}),
			prisma.notification.findMany({ where: { userId: auth.id, readAt: null }, take: 8, orderBy: { createdAt: "desc" } }),
			getCollectionCounts(auth.id),
		]);
		return jsonSafe({ user, packs, quests, recentCards, auctions, notifications, collection: { totalCopies: collection.copies, discovered: collection.discovered } });
	});

	app.get("/user/:username", async (request) => {
		await requireUser(request);
		const { username } = z.object({ username: z.string().min(3).max(24) }).parse(request.params);
		const user = await prisma.user.findUniqueOrThrow({
			where: { username },
			select: {
				id: true,
				username: true,
				avatarUrl: true,
				role: true,
				level: true,
				xp: true,
				wins: true,
				losses: true,
				createdAt: true,
				guildMemberships: { select: { role: true, guild: { select: { name: true, tag: true, logoUrl: true } } } },
			},
		});
		const collection = await getCollectionCounts(user.id);
		return { ...user, collection, winRatio: user.wins + user.losses === 0 ? 0 : user.wins / (user.wins + user.losses) };
	});

	app.get("/notifications", async (request) => {
		const user = await requireUser(request);
		return prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 100 });
	});

	app.get("/notifications/unread-count", async (request) => {
		const user = await requireUser(request);
		return { count: await prisma.notification.count({ where: { userId: user.id, readAt: null } }) };
	});

	app.post("/notifications/read-all", async (request) => {
		const user = await requireUser(request);
		const result = await prisma.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
		return { ok: true, count: result.count };
	});

	app.post("/notifications/:id/read", async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		await prisma.notification.updateMany({ where: { id, userId: user.id }, data: { readAt: new Date() } });
		return { ok: true };
	});
}
