import type { FastifyInstance } from "fastify";
import type { Prisma } from "../../generated/prisma/client.js";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { jsonSafe } from "../lib/json.js";
import { authenticatedRateLimitKey, RATE_LIMITS } from "../lib/rate-limit.js";
import { emitToUser } from "../lib/realtime.js";
import { requireAdmin, requireUser } from "../services/auth.service.js";
import { createNotification } from "../services/notification.service.js";

const userSummarySelect = {
	id: true,
	username: true,
	avatarUrl: true,
	role: true,
	level: true,
	xp: true,
	wins: true,
	losses: true,
} as const;

const cardDefinitionSelect = {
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

const tradeInclude = {
	initiator: { select: userSummarySelect },
	recipient: { select: userSummarySelect },
	items: {
		orderBy: { createdAt: "asc" as const },
		include: {
			cardInstance: {
				select: {
					id: true,
					serialNumber: true,
					status: true,
					ownerId: true,
					definition: { select: cardDefinitionSelect },
				},
			},
		},
	},
} as const;

const tradeCardIds = z.array(z.string().uuid()).max(20);
const socialMessage = z.string().trim().min(1).max(500);
const optionalTradeMessage = z.string().trim().max(500).optional();
const FRIEND_MESSAGE_RETENTION_DAYS = 7;
const FRIEND_MESSAGE_RETENTION_MS = FRIEND_MESSAGE_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const FRIEND_MESSAGE_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
let nextFriendMessageCleanupAt = 0;

async function purgeExpiredFriendMessages() {
	const now = Date.now();
	if (now < nextFriendMessageCleanupAt) return;
	nextFriendMessageCleanupAt = now + FRIEND_MESSAGE_CLEANUP_INTERVAL_MS;
	try {
		await prisma.friendMessage.deleteMany({ where: { createdAt: { lt: new Date(now - FRIEND_MESSAGE_RETENTION_MS) } } });
	} catch (error) {
		nextFriendMessageCleanupAt = 0;
		throw error;
	}
}

function uniqueIds(ids: string[]) {
	return [...new Set(ids)];
}

async function areFriends(firstUserId: string, secondUserId: string) {
	return prisma.friendship.findFirst({
		where: {
			status: "ACCEPTED",
			OR: [
				{ requesterId: firstUserId, addresseeId: secondUserId },
				{ requesterId: secondUserId, addresseeId: firstUserId },
			],
		},
		select: { id: true },
	});
}

function cardSnapshot(card: {
	id: string;
	serialNumber: bigint;
	cardDefinitionId: string;
	definition: { rarity: string; marketValue: bigint; article: { title: string } };
}): Prisma.InputJsonValue {
	return {
		cardInstanceId: card.id,
		cardDefinitionId: card.cardDefinitionId,
		serialNumber: card.serialNumber.toString(),
		title: card.definition.article.title,
		rarity: card.definition.rarity,
		marketValue: card.definition.marketValue.toString(),
	};
}

async function unlockTrades(tx: Prisma.TransactionClient, tradeIds: string[]) {
	if (tradeIds.length === 0) return;
	const items = await tx.tradeItem.findMany({ where: { tradeId: { in: tradeIds } }, select: { cardInstanceId: true } });
	const ids = items.map((item) => item.cardInstanceId);
	if (ids.length) {
		await tx.cardInstance.updateMany({
			where: { id: { in: ids }, status: "LOCKED" },
			data: { status: "AVAILABLE" },
		});
	}
}

export async function socialRoutes(app: FastifyInstance) {
	app.get("/friends", async (request) => {
		const user = await requireUser(request);
		const rows = await prisma.friendship.findMany({
			where: { OR: [{ requesterId: user.id }, { addresseeId: user.id }] },
			orderBy: { updatedAt: "desc" },
			include: {
				requester: { select: userSummarySelect },
				addressee: { select: userSummarySelect },
			},
		});

		const friends = rows
			.filter((row) => row.status === "ACCEPTED")
			.map((row) => ({
				friendshipId: row.id,
				since: row.updatedAt,
				user: row.requesterId === user.id ? row.addressee : row.requester,
			}));
		const incoming = rows
			.filter((row) => row.status === "PENDING" && row.addresseeId === user.id)
			.map((row) => ({ id: row.id, createdAt: row.createdAt, user: row.requester }));
		const outgoing = rows
			.filter((row) => row.status === "PENDING" && row.requesterId === user.id)
			.map((row) => ({ id: row.id, createdAt: row.createdAt, user: row.addressee }));
		return { friends, incoming, outgoing };
	});

	app.post("/friends/requests", { config: { rateLimit: { max: 12, timeWindow: "10 minutes", groupId: "friend-request", keyGenerator: authenticatedRateLimitKey } } }, async (request, reply) => {
		const user = await requireUser(request);
		const { identity } = z.object({ identity: z.string().trim().min(3).max(254) }).parse(request.body);
		const target = await prisma.user.findFirst({
			where: {
				status: "ACTIVE",
				OR: [
					{ username: { equals: identity, mode: "insensitive" } },
					{ email: { equals: identity, mode: "insensitive" } },
				],
			},
			select: { id: true, username: true },
		});
		if (!target) throw Object.assign(new Error("Aucun joueur trouvé avec ce pseudo ou cet e-mail."), { statusCode: 404 });
		if (target.id === user.id) throw Object.assign(new Error("Vous ne pouvez pas vous ajouter vous-même."), { statusCode: 400 });

		const active = await prisma.friendship.findFirst({
			where: {
				status: { in: ["PENDING", "ACCEPTED"] },
				OR: [
					{ requesterId: user.id, addresseeId: target.id },
					{ requesterId: target.id, addresseeId: user.id },
				],
			},
		});
		if (active?.status === "ACCEPTED") throw Object.assign(new Error("Vous êtes déjà amis."), { statusCode: 409 });
		if (active?.status === "PENDING") throw Object.assign(new Error("Une demande d’ami est déjà en attente."), { statusCode: 409 });

		const friendship = await prisma.friendship.upsert({
			where: { requesterId_addresseeId: { requesterId: user.id, addresseeId: target.id } },
			create: { requesterId: user.id, addresseeId: target.id },
			update: { status: "PENDING" },
		});
		await createNotification({
			userId: target.id,
			type: "FRIEND_REQUEST",
			title: "Nouvelle demande d’ami",
			body: `@${user.username} souhaite vous ajouter à ses amis.`,
			metadata: { friendshipId: friendship.id, fromUserId: user.id },
		});
		reply.code(201).send({ id: friendship.id, username: target.username });
	});

	app.post("/friends/requests/:id/accept", { config: { rateLimit: RATE_LIMITS.socialWrite } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const friendship = await prisma.friendship.findUnique({ where: { id } });
		if (!friendship) throw Object.assign(new Error("Demande introuvable."), { statusCode: 404 });
		if (friendship.addresseeId !== user.id) throw Object.assign(new Error("Cette demande ne vous est pas destinée."), { statusCode: 403 });
		const result = await prisma.friendship.updateMany({ where: { id, status: "PENDING" }, data: { status: "ACCEPTED" } });
		if (result.count !== 1) throw Object.assign(new Error("Cette demande n’est plus en attente."), { statusCode: 409 });
		await createNotification({
			userId: friendship.requesterId,
			type: "FRIEND_ACCEPTED",
			title: "Demande acceptée",
			body: `@${user.username} a accepté votre demande d’ami.`,
			metadata: { friendshipId: id, friendUserId: user.id },
		});
		return { ok: true };
	});

	app.post("/friends/requests/:id/decline", { config: { rateLimit: RATE_LIMITS.socialWrite } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const result = await prisma.friendship.updateMany({
			where: { id, addresseeId: user.id, status: "PENDING" },
			data: { status: "DECLINED" },
		});
		if (result.count !== 1) throw Object.assign(new Error("Cette demande n’est plus disponible."), { statusCode: 409 });
		return { ok: true };
	});

	app.delete("/friends/:friendId", { config: { rateLimit: RATE_LIMITS.socialWrite } }, async (request) => {
		const user = await requireUser(request);
		const { friendId } = z.object({ friendId: z.string().uuid() }).parse(request.params);
		const friendship = await areFriends(user.id, friendId);
		if (!friendship) throw Object.assign(new Error("Ce joueur n’est pas dans vos amis."), { statusCode: 404 });

		await prisma.$transaction(async (tx) => {
			await tx.friendship.update({ where: { id: friendship.id }, data: { status: "CANCELLED" } });
			await tx.friendMessage.deleteMany({
				where: {
					OR: [
						{ senderId: user.id, recipientId: friendId },
						{ senderId: friendId, recipientId: user.id },
					],
				},
			});
			const activeTrades = await tx.trade.findMany({
				where: {
					status: { in: ["PENDING_RECIPIENT", "PENDING_FINAL_CONFIRMATION"] },
					OR: [
						{ initiatorId: user.id, recipientId: friendId },
						{ initiatorId: friendId, recipientId: user.id },
					],
				},
				select: { id: true },
			});
			const ids = activeTrades.map((trade) => trade.id);
			await unlockTrades(tx, ids);
			if (ids.length) await tx.trade.updateMany({ where: { id: { in: ids } }, data: { status: "CANCELLED" } });
		});
		return { ok: true };
	});

	app.get("/friends/:friendId/messages", async (request) => {
		const user = await requireUser(request);
		const { friendId } = z.object({ friendId: z.string().uuid() }).parse(request.params);
		const query = z.object({ limit: z.coerce.number().int().min(1).max(100).default(100) }).parse(request.query);
		if (!(await areFriends(user.id, friendId))) throw Object.assign(new Error("La messagerie est réservée aux amis."), { statusCode: 403 });

		await purgeExpiredFriendMessages();
		const cutoff = new Date(Date.now() - FRIEND_MESSAGE_RETENTION_MS);
		const latest = await prisma.friendMessage.findMany({
			where: {
				createdAt: { gte: cutoff },
				OR: [
					{ senderId: user.id, recipientId: friendId },
					{ senderId: friendId, recipientId: user.id },
				],
			},
			orderBy: { createdAt: "desc" },
			take: query.limit,
			select: { id: true, senderId: true, recipientId: true, body: true, createdAt: true },
		});
		return { retentionDays: FRIEND_MESSAGE_RETENTION_DAYS, messages: latest.reverse() };
	});

	app.post("/friends/:friendId/messages", { config: { rateLimit: { max: 30, timeWindow: "1 minute", groupId: "friend-message", keyGenerator: authenticatedRateLimitKey } } }, async (request, reply) => {
		const user = await requireUser(request);
		const { friendId } = z.object({ friendId: z.string().uuid() }).parse(request.params);
		const { body } = z.object({ body: socialMessage }).parse(request.body);
		if (!(await areFriends(user.id, friendId))) throw Object.assign(new Error("La messagerie est réservée aux amis."), { statusCode: 403 });

		await purgeExpiredFriendMessages();
		const message = await prisma.friendMessage.create({
			data: { senderId: user.id, recipientId: friendId, body },
			select: { id: true, senderId: true, recipientId: true, body: true, createdAt: true },
		});
		emitToUser(user.id, "friend:message", message);
		emitToUser(friendId, "friend:message", message);
		reply.code(201).send(message);
	});

	app.get("/friends/:friendId/profile", { config: { rateLimit: RATE_LIMITS.heavyRead } }, async (request) => {
		const viewer = await requireUser(request);
		const { friendId } = z.object({ friendId: z.string().uuid() }).parse(request.params);
		if (viewer.id !== friendId && viewer.role !== "ADMIN" && !(await areFriends(viewer.id, friendId))) {
			throw Object.assign(new Error("Ce profil est réservé aux amis."), { statusCode: 403 });
		}
		const user = await prisma.user.findFirst({
			where: { id: friendId, status: "ACTIVE" },
			select: {
				...userSummarySelect,
				createdAt: true,
				guildMemberships: {
					take: 1,
					select: { role: true, guild: { select: { id: true, name: true, tag: true, logoUrl: true, level: true } } },
				},
			},
		});
		if (!user) throw Object.assign(new Error("Joueur introuvable."), { statusCode: 404 });

		const [copies, distinct, showcase, collection] = await Promise.all([
			prisma.cardInstance.count({ where: { ownerId: friendId, recycledAt: null } }),
			prisma.cardInstance.groupBy({ by: ["cardDefinitionId"], where: { ownerId: friendId, recycledAt: null }, _count: true }),
			prisma.profileShowcaseSlot.findMany({
				where: { userId: friendId, cardInstance: { ownerId: friendId, recycledAt: null } },
				orderBy: { slot: "asc" },
				include: { cardInstance: { select: { id: true, serialNumber: true, definition: { select: cardDefinitionSelect } } } },
			}),
			prisma.cardDefinition.findMany({
				where: { active: true, instances: { some: { ownerId: friendId, recycledAt: null } } },
				orderBy: [{ rarityScore: "desc" }, { id: "asc" }],
				take: 48,
				select: {
					...cardDefinitionSelect,
					_count: { select: { instances: { where: { ownerId: friendId, recycledAt: null } } } },
				},
			}),
		]);

		return jsonSafe({
			user,
			collection: { copies, discovered: distinct.length, items: collection },
			showcase,
		});
	});

	app.get("/showcase", async (request) => {
		const user = await requireUser(request);
		return jsonSafe(
			await prisma.profileShowcaseSlot.findMany({
				where: { userId: user.id, cardInstance: { ownerId: user.id, recycledAt: null } },
				orderBy: { slot: "asc" },
				include: { cardInstance: { select: { id: true, serialNumber: true, definition: { select: cardDefinitionSelect } } } },
			})
		);
	});

	app.patch("/showcase", { config: { rateLimit: RATE_LIMITS.profileWrite } }, async (request) => {
		const user = await requireUser(request);
		const parsed = z.object({ cardInstanceIds: z.array(z.string().uuid()).max(5) }).parse(request.body);
		const ids = uniqueIds(parsed.cardInstanceIds);
		if (ids.length !== parsed.cardInstanceIds.length) throw Object.assign(new Error("Une même carte ne peut apparaître qu’une fois dans la vitrine."), { statusCode: 400 });
		const owned = ids.length ? await prisma.cardInstance.count({ where: { id: { in: ids }, ownerId: user.id, recycledAt: null } }) : 0;
		if (owned !== ids.length) throw Object.assign(new Error("Une carte sélectionnée ne vous appartient plus."), { statusCode: 409 });

		await prisma.$transaction(async (tx) => {
			await tx.profileShowcaseSlot.deleteMany({ where: { userId: user.id } });
			if (ids.length) {
				await tx.profileShowcaseSlot.createMany({
					data: ids.map((cardInstanceId, slot) => ({ userId: user.id, cardInstanceId, slot })),
				});
			}
		});
		return { ok: true };
	});

	app.get("/trades", async (request) => {
		const user = await requireUser(request);
		const query = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) }).parse(request.query);
		return jsonSafe(
			await prisma.trade.findMany({
				where: { OR: [{ initiatorId: user.id }, { recipientId: user.id }] },
				orderBy: { updatedAt: "desc" },
				take: query.limit,
				include: tradeInclude,
			})
		);
	});

	app.post("/trades", { config: { rateLimit: RATE_LIMITS.tradeWrite } }, async (request, reply) => {
		const user = await requireUser(request);
		const parsed = z.object({ friendId: z.string().uuid(), cardInstanceIds: tradeCardIds.min(1), message: optionalTradeMessage }).parse(request.body);
		const ids = uniqueIds(parsed.cardInstanceIds);
		if (ids.length !== parsed.cardInstanceIds.length) throw Object.assign(new Error("Une carte est présente plusieurs fois dans l’offre."), { statusCode: 400 });
		if (!(await areFriends(user.id, parsed.friendId))) throw Object.assign(new Error("Les échanges sont réservés aux amis."), { statusCode: 403 });

		const trade = await prisma.$transaction(
			async (tx) => {
				const cards = await tx.cardInstance.findMany({
					where: { id: { in: ids }, ownerId: user.id, status: "AVAILABLE" },
					include: { definition: { select: { rarity: true, marketValue: true, article: { select: { title: true } } } } },
				});
				if (cards.length !== ids.length) throw Object.assign(new Error("Une ou plusieurs cartes ne sont plus disponibles."), { statusCode: 409 });
				const locked = await tx.cardInstance.updateMany({
					where: { id: { in: ids }, ownerId: user.id, status: "AVAILABLE" },
					data: { status: "LOCKED" },
				});
				if (locked.count !== ids.length) throw Object.assign(new Error("Une carte vient d’être utilisée ailleurs. Réessayez."), { statusCode: 409 });
				return tx.trade.create({
					data: {
						initiatorId: user.id,
						recipientId: parsed.friendId,
						initiatorMessage: parsed.message || null,
						items: {
							create: cards.map((card) => ({
								offeredById: user.id,
								cardInstanceId: card.id,
								side: "INITIATOR",
								snapshot: cardSnapshot(card),
							})),
						},
					},
					include: tradeInclude,
				});
			},
			{ isolationLevel: "Serializable" }
		);
		await createNotification({
			userId: parsed.friendId,
			type: "TRADE_REQUEST",
			title: "Nouvelle proposition d’échange",
			body: `@${user.username} vous propose un échange de cartes.`,
			metadata: { tradeId: trade.id, fromUserId: user.id },
		});
		reply.code(201).send(jsonSafe(trade));
	});

	app.post("/trades/:id/respond", { config: { rateLimit: RATE_LIMITS.tradeWrite } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const parsed = z.object({ accept: z.boolean(), cardInstanceIds: tradeCardIds.default([]), message: optionalTradeMessage }).parse(request.body);
		const ids = uniqueIds(parsed.cardInstanceIds);
		if (ids.length !== parsed.cardInstanceIds.length) throw Object.assign(new Error("Une carte est présente plusieurs fois dans votre réponse."), { statusCode: 400 });

		const trade = await prisma.$transaction(
			async (tx) => {
				await tx.$queryRaw`SELECT id FROM "Trade" WHERE id = ${id}::uuid FOR UPDATE`;
				const current = await tx.trade.findUnique({ where: { id }, include: { items: true } });
				if (!current) throw Object.assign(new Error("Échange introuvable."), { statusCode: 404 });
				if (current.recipientId !== user.id) throw Object.assign(new Error("Cet échange ne vous est pas destiné."), { statusCode: 403 });
				if (current.status !== "PENDING_RECIPIENT") throw Object.assign(new Error("Cet échange a déjà reçu une réponse."), { statusCode: 409 });

				if (!parsed.accept) {
					await unlockTrades(tx, [id]);
					return tx.trade.update({
						where: { id },
						data: { status: "DECLINED", recipientRespondedAt: new Date(), recipientMessage: parsed.message || null },
						include: tradeInclude,
					});
				}

				if (ids.length) {
					const cards = await tx.cardInstance.findMany({
						where: { id: { in: ids }, ownerId: user.id, status: "AVAILABLE" },
						include: { definition: { select: { rarity: true, marketValue: true, article: { select: { title: true } } } } },
					});
					if (cards.length !== ids.length) throw Object.assign(new Error("Une ou plusieurs cartes choisies ne sont plus disponibles."), { statusCode: 409 });
					const locked = await tx.cardInstance.updateMany({
						where: { id: { in: ids }, ownerId: user.id, status: "AVAILABLE" },
						data: { status: "LOCKED" },
					});
					if (locked.count !== ids.length) throw Object.assign(new Error("Une carte vient d’être utilisée ailleurs. Réessayez."), { statusCode: 409 });
					await tx.tradeItem.createMany({
						data: cards.map((card) => ({
							tradeId: id,
							offeredById: user.id,
							cardInstanceId: card.id,
							side: "RECIPIENT",
							snapshot: cardSnapshot(card),
						})),
					});
				}
				return tx.trade.update({
					where: { id },
					data: { status: "PENDING_FINAL_CONFIRMATION", recipientRespondedAt: new Date(), recipientMessage: parsed.message || null },
					include: tradeInclude,
				});
			},
			{ isolationLevel: "Serializable" }
		);

		if (trade.status === "DECLINED") {
			await createNotification({
				userId: trade.initiatorId,
				type: "TRADE_DECLINED",
				title: "Échange refusé",
				body: `@${user.username} a refusé votre proposition.`,
				metadata: { tradeId: id },
			});
		} else {
			await createNotification({
				userId: trade.initiatorId,
				type: "TRADE_FINAL_CONFIRMATION",
				title: "Échange prêt à confirmer",
				body: `@${user.username} a validé sa contrepartie. Vérifiez puis confirmez l’échange.`,
				metadata: { tradeId: id },
			});
		}
		return jsonSafe(trade);
	});

	app.post("/trades/:id/confirm", { config: { rateLimit: RATE_LIMITS.tradeWrite } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);

		const trade = await prisma.$transaction(
			async (tx) => {
				await tx.$queryRaw`SELECT id FROM "Trade" WHERE id = ${id}::uuid FOR UPDATE`;
				const current = await tx.trade.findUnique({ where: { id }, include: { items: true } });
				if (!current) throw Object.assign(new Error("Échange introuvable."), { statusCode: 404 });
				if (current.initiatorId !== user.id) throw Object.assign(new Error("Seul l’émetteur peut effectuer la confirmation finale."), { statusCode: 403 });
				if (current.status !== "PENDING_FINAL_CONFIRMATION") throw Object.assign(new Error("Cet échange n’attend pas de confirmation finale."), { statusCode: 409 });
				if (current.items.length === 0) throw Object.assign(new Error("Cet échange ne contient aucune carte."), { statusCode: 409 });

				const ids = current.items.map((item) => item.cardInstanceId);
				await tx.profileShowcaseSlot.deleteMany({ where: { cardInstanceId: { in: ids } } });

				for (const item of current.items) {
					const targetOwnerId = item.side === "INITIATOR" ? current.recipientId : current.initiatorId;
					const moved = await tx.cardInstance.updateMany({
						where: { id: item.cardInstanceId, ownerId: item.offeredById, status: "LOCKED" },
						data: { ownerId: targetOwnerId, status: "AVAILABLE", favorite: false },
					});
					if (moved.count !== 1) throw Object.assign(new Error("L’état des cartes a changé. Aucun transfert n’a été effectué."), { statusCode: 409 });
				}

				const completed = await tx.trade.update({
					where: { id },
					data: { status: "COMPLETED", completedAt: new Date() },
					include: tradeInclude,
				});
				await tx.auditLog.create({
					data: {
						actorUserId: user.id,
						action: "TRADE_COMPLETED",
						targetType: "Trade",
						targetId: id,
						after: {
							initiatorId: current.initiatorId,
							recipientId: current.recipientId,
							items: current.items.map((item) => ({
								side: item.side,
								offeredById: item.offeredById,
								cardInstanceId: item.cardInstanceId,
								snapshot: item.snapshot,
							})),
						} as unknown as Prisma.InputJsonValue,
					},
				});
				return completed;
			},
			{ isolationLevel: "Serializable" }
		);

		await Promise.all([
			createNotification({
				userId: trade.recipientId,
				type: "TRADE_COMPLETED",
				title: "Échange terminé",
				body: `@${user.username} a confirmé l’échange. Les cartes ont été transférées.`,
				metadata: { tradeId: id },
			}),
			createNotification({
				userId: trade.initiatorId,
				type: "TRADE_RECEIPT",
				title: "Reçu d’échange disponible",
				body: "Votre échange est finalisé et archivé dans votre historique.",
				metadata: { tradeId: id },
			}),
		]);
		return jsonSafe(trade);
	});

	app.post("/trades/:id/cancel", { config: { rateLimit: RATE_LIMITS.tradeWrite } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const trade = await prisma.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM "Trade" WHERE id = ${id}::uuid FOR UPDATE`;
			const current = await tx.trade.findUnique({ where: { id } });
			if (!current) throw Object.assign(new Error("Échange introuvable."), { statusCode: 404 });
			if (![current.initiatorId, current.recipientId].includes(user.id)) throw Object.assign(new Error("Vous ne participez pas à cet échange."), { statusCode: 403 });
			if (!["PENDING_RECIPIENT", "PENDING_FINAL_CONFIRMATION"].includes(current.status)) {
				throw Object.assign(new Error("Cet échange ne peut plus être annulé."), { statusCode: 409 });
			}
			await unlockTrades(tx, [id]);
			return tx.trade.update({ where: { id }, data: { status: "CANCELLED" }, include: tradeInclude });
		});
		const otherUserId = trade.initiatorId === user.id ? trade.recipientId : trade.initiatorId;
		await createNotification({
			userId: otherUserId,
			type: "TRADE_CANCELLED",
			title: "Échange annulé",
			body: `@${user.username} a annulé l’échange en cours.`,
			metadata: { tradeId: id },
		});
		return jsonSafe(trade);
	});

	app.get("/admin/trades", async (request) => {
		await requireAdmin(request);
		const query = z.object({ limit: z.coerce.number().int().min(1).max(250).default(100) }).parse(request.query);
		return jsonSafe(
			await prisma.trade.findMany({
				orderBy: { updatedAt: "desc" },
				take: query.limit,
				include: tradeInclude,
			})
		);
	});
}
