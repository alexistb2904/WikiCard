import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Prisma } from "../../generated/prisma/client.js";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { enforceAdminMutationRateLimit } from "../lib/rate-limit.js";
import { redis } from "../lib/redis.js";
import { getAuctionQueue, getBattleQueue, getMaintenanceQueue, getWikipediaQueue, jobKey } from "../lib/queues.js";
import { jsonSafe } from "../lib/json.js";
import { disconnectUserSockets, emitToBattle } from "../lib/realtime.js";
import { hashPassword, invalidateUserSessionCache, requireAdmin } from "../services/auth.service.js";
import { secureToken } from "../lib/security.js";
import { getRuntimeGameConfig, invalidateGameConfigCache, parseEditableGameConfigValue } from "../services/config.service.js";
import { levelFromXp, validateDropRates } from "@wikicard/shared";
import { cancelAuction, settleAuction } from "../services/market.service.js";
import { purgeCardDefinitions } from "../services/admin-card.service.js";
import { invalidateLibraryCache } from "../services/catalog-cache.service.js";
import { getPublicDemoPack, resetPublicDemoPack } from "../services/demo-pack.service.js";
import { createNotification } from "../services/notification.service.js";
import { getShopCatalog, invalidateShopCatalogCache, shopCatalogSchema } from "../services/shop.service.js";

export async function adminRoutes(app: FastifyInstance) {
	app.addHook("preHandler", enforceAdminMutationRateLimit);
	app.get("/admin/dashboard", async (request) => {
		await requireAdmin(request);
		const since24h = new Date(Date.now() - 86_400_000);
		const [users, activeUsers, newUsers, packs, cards, auctions, battles, guilds, wallet, transactions, rarityDistribution, openReports] = await Promise.all([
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
			prisma.moderationReport.count({ where: { status: { in: ["OPEN", "IN_REVIEW"] } } }),
		]);
		return jsonSafe({
			users,
			activeUsers,
			newUsers,
			packsOpened24h: packs,
			cardInstances: cards,
			auctions24h: auctions,
			battles24h: battles,
			guilds,
			creditsInCirculation: wallet._sum.balance ?? 0n,
			transactions24h: transactions,
			openModerationReports: openReports,
			rarityDistribution,
		});
	});

	app.get("/admin/users", async (request) => {
		await requireAdmin(request);
		const query = z
			.object({
				q: z.string().max(120).optional(),
				role: z.enum(["USER", "VIP", "ADMIN"]).optional(),
				status: z.enum(["ACTIVE", "SUSPENDED", "BANNED", "DELETED"]).optional(),
				page: z.coerce.number().int().min(1).default(1),
				limit: z.coerce.number().int().min(1).max(100).default(50),
			})
			.parse(request.query);
		const where: any = {
			...(query.role ? { role: query.role } : {}),
			...(query.status ? { status: query.status } : {}),
			...(query.q ? { OR: [{ username: { contains: query.q, mode: "insensitive" } }, { email: { contains: query.q, mode: "insensitive" } }] } : {}),
		};
		const [items, total] = await Promise.all([
			prisma.user.findMany({
				where,
				skip: (query.page - 1) * query.limit,
				take: query.limit,
				orderBy: { createdAt: "desc" },
				select: {
					id: true,
					username: true,
					email: true,
					role: true,
					status: true,
					level: true,
					xp: true,
					wins: true,
					losses: true,
					createdAt: true,
					wallet: { select: { balance: true } },
					_count: { select: { cards: true, decks: true, battlePlayers: true } },
				},
			}),
			prisma.user.count({ where }),
		]);
		return jsonSafe({ items, total });
	});

	app.get("/admin/users/:id", async (request) => {
		await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const user = await prisma.user.findUniqueOrThrow({
			where: { id },
			select: {
				id: true,
				username: true,
				email: true,
				role: true,
				status: true,
				avatarUrl: true,
				emailVerifiedAt: true,
				xp: true,
				level: true,
				packCount: true,
				lastPackGenerationAt: true,
				pityCounter: true,
				wins: true,
				losses: true,
				createdAt: true,
				updatedAt: true,
				wallet: { select: { id: true, balance: true, createdAt: true, updatedAt: true } },
				_count: { select: { cards: true, decks: true, packOpenings: true, auctions: true, bids: true, battlePlayers: true, notifications: true } },
			},
		});
		const [walletTransactions, sessions, cards, decks, packOpenings, auctions, battles, guildMemberships, questProgress, auditLogs] = await Promise.all([
			prisma.walletTransaction.findMany({ where: { wallet: { userId: id } }, orderBy: { createdAt: "desc" }, take: 50 }),
			prisma.session.findMany({
				where: { userId: id },
				orderBy: { createdAt: "desc" },
				take: 25,
				select: { id: true, createdAt: true, lastSeenAt: true, expiresAt: true, refreshExpiresAt: true, revokedAt: true, userAgent: true },
			}),
			prisma.cardInstance.findMany({
				where: { ownerId: id },
				orderBy: { mintedAt: "desc" },
				take: 100,
				include: {
					definition: { include: { article: { select: { title: true, imageUrl: true } } } },
					deckCard: { select: { id: true, deckId: true } },
					auction: { select: { id: true, status: true, currentPrice: true, endsAt: true } },
				},
			}),
			prisma.deck.findMany({
				where: { userId: id },
				orderBy: { updatedAt: "desc" },
				include: {
					cards: {
						orderBy: { slot: "asc" },
						include: { cardInstance: { include: { definition: { include: { article: { select: { title: true, imageUrl: true } } } } } } },
					},
				},
			}),
			prisma.packOpening.findMany({
				where: { userId: id },
				orderBy: { createdAt: "desc" },
				take: 25,
				include: { cards: { orderBy: { position: "asc" }, include: { definition: { include: { article: { select: { title: true, imageUrl: true } } } } } } },
			}),
			prisma.auction.findMany({
				where: { OR: [{ sellerId: id }, { winnerId: id }] },
				orderBy: { createdAt: "desc" },
				take: 25,
				include: {
					seller: { select: { username: true } },
					winner: { select: { username: true } },
					cardInstance: { include: { definition: { include: { article: { select: { title: true } } } } } },
				},
			}),
			prisma.battle.findMany({
				where: { OR: [{ challengerId: id }, { opponentId: id }] },
				orderBy: { createdAt: "desc" },
				take: 25,
				include: { challenger: { select: { username: true } }, opponent: { select: { username: true } } },
			}),
			prisma.guildMember.findMany({
				where: { userId: id },
				orderBy: { joinedAt: "desc" },
				include: { guild: { select: { id: true, name: true, tag: true, active: true } } },
			}),
			prisma.questProgress.findMany({
				where: { userId: id },
				orderBy: { updatedAt: "desc" },
				take: 50,
				include: { quest: { select: { key: true, title: true, cadence: true } } },
			}),
			prisma.auditLog.findMany({ where: { targetType: "User", targetId: id }, orderBy: { createdAt: "desc" }, take: 50, include: { actor: { select: { username: true } } } }),
		]);
		return jsonSafe({ user, walletTransactions, sessions, cards, decks, packOpenings, auctions, battles, guildMemberships, questProgress, auditLogs });
	});

	app.patch("/admin/users/:id/progression", async (request) => {
		const admin = await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const body = z
			.object({
				xp: z.number().int().min(0).max(1_000_000_000).optional(),
				level: z.number().int().min(1).max(9999).optional(),
				packCount: z.number().int().min(0).max(1000).optional(),
				pityCounter: z.number().int().min(0).max(10000).optional(),
				wins: z.number().int().min(0).max(1_000_000).optional(),
				losses: z.number().int().min(0).max(1_000_000).optional(),
				reason: z.string().trim().min(5).max(500),
			})
			.refine((value) => ["xp", "level", "packCount", "pityCounter", "wins", "losses"].some((key) => value[key as keyof typeof value] !== undefined), {
				message: "At least one progression value is required",
			})
			.parse(request.body);
		const before = await prisma.user.findUniqueOrThrow({
			where: { id },
			select: { status: true, xp: true, level: true, packCount: true, pityCounter: true, wins: true, losses: true },
		});
		if (before.status === "DELETED") throw Object.assign(new Error("Deleted accounts are immutable"), { statusCode: 409 });
		const { reason, ...candidate } = body;
		const data = Object.fromEntries(Object.entries(candidate).filter(([, value]) => value !== undefined)) as Prisma.UserUpdateInput;
		if (body.xp !== undefined && body.level === undefined) data.level = levelFromXp(body.xp);
		const after = await prisma.user.update({ where: { id }, data, select: { xp: true, level: true, packCount: true, pityCounter: true, wins: true, losses: true } });
		await prisma.auditLog.create({ data: { actorUserId: admin.id, action: "USER_PROGRESSION_UPDATE", targetType: "User", targetId: id, reason, before, after } });
		return after;
	});

	app.post("/admin/users/:id/sessions/revoke", async (request) => {
		const admin = await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const { reason } = z.object({ reason: z.string().trim().min(5).max(500) }).parse(request.body);
		if (id === admin.id) throw Object.assign(new Error("Use normal logout for your own administrator session"), { statusCode: 409 });
		const result = await prisma.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
		await invalidateUserSessionCache(id);
		disconnectUserSockets(id);
		await prisma.auditLog.create({
			data: { actorUserId: admin.id, action: "USER_SESSIONS_REVOKE", targetType: "User", targetId: id, reason, after: { revokedSessions: result.count } },
		});
		return { ok: true, revoked: result.count };
	});

	app.delete("/admin/users/:id/cards/:instanceId", async (request) => {
		const admin = await requireAdmin(request);
		const { id, instanceId } = z.object({ id: z.string().uuid(), instanceId: z.string().uuid() }).parse(request.params);
		const { reason } = z.object({ reason: z.string().trim().min(5).max(500) }).parse(request.body);
		const instance = await prisma.cardInstance.findUniqueOrThrow({
			where: { id: instanceId },
			include: { definition: { include: { article: { select: { title: true } } } }, deckCard: true, auction: true },
		});
		if (instance.ownerId !== id) throw Object.assign(new Error("This card does not belong to this player"), { statusCode: 409 });
		if (instance.deckCard) throw Object.assign(new Error("Remove this card from its deck before deleting it"), { statusCode: 409 });
		if (instance.auction) throw Object.assign(new Error("This card has auction history and cannot be physically deleted without breaking market history"), { statusCode: 409 });
		await prisma.cardInstance.delete({ where: { id: instanceId } });
		await prisma.auditLog.create({
			data: {
				actorUserId: admin.id,
				action: "USER_CARD_REMOVE",
				targetType: "User",
				targetId: id,
				reason,
				before: { instanceId, cardDefinitionId: instance.cardDefinitionId, title: instance.definition.article.title, status: instance.status },
			},
		});
		return { ok: true };
	});

	app.delete("/admin/users/:id", async (request) => {
		const admin = await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const { reason } = z.object({ reason: z.string().trim().min(5).max(500) }).parse(request.body);
		if (id === admin.id) throw Object.assign(new Error("You cannot delete your own administrator account"), { statusCode: 409 });
		const before = await prisma.user.findUniqueOrThrow({ where: { id }, select: { email: true, username: true, role: true, status: true, avatarUrl: true } });
		if (before.status === "DELETED") return { ok: true, alreadyDeleted: true };
		if (before.role === "ADMIN") {
			const admins = await prisma.user.count({ where: { role: "ADMIN", status: "ACTIVE" } });
			if (admins <= 1) throw Object.assign(new Error("The last active administrator cannot be deleted"), { statusCode: 409 });
		}
		const ownedActiveGuilds = await prisma.guild.count({ where: { ownerId: id, active: true } });
		if (ownedActiveGuilds > 0) throw Object.assign(new Error("Transfer or deactivate the player's owned guilds before deleting the account"), { statusCode: 409 });
		const passwordHash = await hashPassword(secureToken(48));
		await invalidateUserSessionCache(id);
		const anonymized = {
			email: `deleted+${id}@invalid.wikicard`,
			username: `deleted_${id.replaceAll("-", "").slice(0, 12)}`,
			avatarUrl: null,
			emailVerifiedAt: null,
			passwordHash,
			role: "USER" as const,
			status: "DELETED" as const,
		};
		await prisma.$transaction(async (tx) => {
			await tx.user.update({ where: { id }, data: anonymized });
			await tx.session.deleteMany({ where: { userId: id } });
			await tx.passwordResetToken.deleteMany({ where: { userId: id } });
			await tx.notification.deleteMany({ where: { userId: id } });
			await tx.auditLog.updateMany({
				where: { targetType: "User", targetId: id, action: "USER_UPDATE" },
				data: {
					reason: "Historique d'identité anonymisé après suppression du compte",
					before: { redacted: true },
					after: { redacted: true },
				},
			});
			await tx.auditLog.create({
				data: {
					actorUserId: admin.id,
					action: "USER_DELETE",
					targetType: "User",
					targetId: id,
					reason,
					before: { role: before.role, status: before.status, hadAvatar: Boolean(before.avatarUrl) },
					after: { role: anonymized.role, status: anonymized.status },
					metadata: { mode: "anonymize", directIdentifiersRemoved: true },
				},
			});
		});
		disconnectUserSockets(id);
		return { ok: true, anonymized: true };
	});

	app.patch("/admin/users/:id", async (request) => {
		const admin = await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const change = z
			.object({
				username: z
					.string()
					.trim()
					.min(3)
					.max(24)
					.regex(/^[\p{L}\p{N}_-]+$/u)
					.optional(),
				email: z
					.string()
					.trim()
					.email()
					.max(255)
					.transform((value) => value.toLocaleLowerCase("fr-FR"))
					.optional(),
				avatarUrl: z.string().url().nullable().optional(),
				role: z.enum(["USER", "VIP", "ADMIN"]).optional(),
				status: z.enum(["ACTIVE", "SUSPENDED", "BANNED"]).optional(),
				reason: z.string().trim().min(5).max(500),
			})
			.parse(request.body);
		if (id === admin.id && ((change.role && change.role !== "ADMIN") || (change.status && change.status !== "ACTIVE")))
			throw Object.assign(new Error("You cannot remove your own admin access"), { statusCode: 409 });
		const before = await prisma.user.findUniqueOrThrow({ where: { id }, select: { username: true, email: true, avatarUrl: true, role: true, status: true } });
		if (before.status === "DELETED") throw Object.assign(new Error("Deleted accounts cannot be reactivated or edited"), { statusCode: 409 });
		if (change.username !== undefined && change.username !== before.username) {
			const usernameOwner = await prisma.user.findFirst({
				where: { username: { equals: change.username, mode: "insensitive" } },
				select: { id: true },
			});
			if (usernameOwner && usernameOwner.id !== id) throw Object.assign(new Error("Ce pseudo est déjà utilisé"), { statusCode: 409 });
		}
		if (change.email !== undefined && change.email !== before.email) {
			const emailOwner = await prisma.user.findUnique({ where: { email: change.email }, select: { id: true } });
			if (emailOwner && emailOwner.id !== id) throw Object.assign(new Error("Cette adresse e-mail est déjà utilisée"), { statusCode: 409 });
		}
		const after = await prisma.user.update({
			where: { id },
			data: {
				...(change.username !== undefined ? { username: change.username } : {}),
				...(change.email !== undefined ? { email: change.email } : {}),
				...(change.avatarUrl !== undefined ? { avatarUrl: change.avatarUrl } : {}),
				...(change.role ? { role: change.role } : {}),
				...(change.status ? { status: change.status } : {}),
			},
			select: { username: true, email: true, avatarUrl: true, role: true, status: true },
		});
		await prisma.auditLog.create({ data: { actorUserId: admin.id, action: "USER_UPDATE", targetType: "User", targetId: id, reason: change.reason, before, after } });
		if (change.status && change.status !== "ACTIVE") {
			await prisma.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
			disconnectUserSockets(id);
		}
		if (change.username !== undefined || change.role !== undefined || change.status !== undefined) await invalidateUserSessionCache(id);
		return after;
	});

	app.post("/admin/users/:id/credits", async (request) => {
		const admin = await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const body = z
			.object({ amount: z.coerce.bigint().refine((v) => v !== 0n), reason: z.string().trim().min(5).max(500), idempotencyKey: z.string().uuid() })
			.parse(request.body);
		return jsonSafe(
			await prisma.$transaction(async (tx) => {
				const duplicate = await tx.walletTransaction.findUnique({ where: { idempotencyKey: body.idempotencyKey } });
				if (duplicate) return duplicate;
				await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id}::uuid FOR UPDATE`;
				const user = await tx.user.findUniqueOrThrow({ where: { id }, select: { status: true } });
				if (user.status === "DELETED") throw Object.assign(new Error("Deleted accounts cannot receive wallet adjustments"), { statusCode: 409 });
				await tx.wallet.upsert({ where: { userId: id }, create: { userId: id }, update: {} });
				await tx.$queryRaw`SELECT id FROM "Wallet" WHERE "userId" = ${id}::uuid FOR UPDATE`;
				const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId: id } });
				const after = wallet.balance + body.amount;
				if (after < 0n) throw Object.assign(new Error("Cannot make wallet negative"), { statusCode: 409 });
				await tx.wallet.update({ where: { id: wallet.id }, data: { balance: after, version: { increment: 1 } } });
				const entry = await tx.walletTransaction.create({
					data: {
						walletId: wallet.id,
						amount: body.amount,
						balanceBefore: wallet.balance,
						balanceAfter: after,
						type: body.amount > 0n ? "ADMIN_GRANT" : "ADMIN_REMOVE",
						originType: "AdminAction",
						originId: admin.id,
						idempotencyKey: body.idempotencyKey,
						metadata: { reason: body.reason, adminId: admin.id },
					},
				});
				await tx.auditLog.create({
					data: {
						actorUserId: admin.id,
						action: body.amount > 0n ? "CREDITS_ADD" : "CREDITS_REMOVE",
						targetType: "User",
						targetId: id,
						reason: body.reason,
						before: { balance: wallet.balance.toString() },
						after: { balance: after.toString(), amount: body.amount.toString() },
					},
				});
				return entry;
			})
		);
	});

	app.post("/admin/users/:id/cards", async (request) => {
		const admin = await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const body = z.object({ cardDefinitionId: z.string().uuid(), reason: z.string().trim().min(5).max(500) }).parse(request.body);
		const [user, definition] = await Promise.all([
			prisma.user.findUniqueOrThrow({ where: { id }, select: { status: true } }),
			prisma.cardDefinition.findUniqueOrThrow({ where: { id: body.cardDefinitionId }, include: { article: { select: { title: true } } } }),
		]);
		if (user.status === "DELETED") throw Object.assign(new Error("Cannot grant cards to a deleted account"), { statusCode: 409 });
		const instance = await prisma.cardInstance.create({ data: { cardDefinitionId: definition.id, ownerId: id } });
		await prisma.auditLog.create({
			data: {
				actorUserId: admin.id,
				action: "USER_CARD_GRANT",
				targetType: "User",
				targetId: id,
				reason: body.reason,
				after: { instanceId: instance.id, cardDefinitionId: definition.id, title: definition.article.title },
			},
		});
		return jsonSafe(instance);
	});

	app.patch("/admin/card-instances/:id", async (request) => {
		const admin = await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const body = z.object({ locked: z.boolean(), reason: z.string().trim().min(5).max(500) }).parse(request.body);
		const before = await prisma.cardInstance.findUniqueOrThrow({ where: { id }, include: { deckCard: true, auction: true } });
		if (before.recycledAt) {
			throw Object.assign(new Error("Recycled cards cannot be locked or unlocked administratively"), { statusCode: 409 });
		}
		if (before.deckCard || before.auction || before.status === "IN_DECK" || before.status === "IN_AUCTION") {
			throw Object.assign(new Error("Cards used by a deck or auction cannot be locked or unlocked administratively"), { statusCode: 409 });
		}
		const desired = body.locked ? "LOCKED" : "AVAILABLE";
		if (!["AVAILABLE", "LOCKED"].includes(before.status)) throw Object.assign(new Error("Unsupported card state transition"), { statusCode: 409 });
		const after = await prisma.cardInstance.update({ where: { id }, data: { status: desired } });
		await prisma.auditLog.create({
			data: {
				actorUserId: admin.id,
				action: body.locked ? "CARD_INSTANCE_LOCK" : "CARD_INSTANCE_UNLOCK",
				targetType: "CardInstance",
				targetId: id,
				reason: body.reason,
				before: { status: before.status, ownerId: before.ownerId },
				after: { status: after.status, ownerId: after.ownerId },
			},
		});
		return jsonSafe(after);
	});

	app.get("/admin/cards/purge-preview", async (request) => {
		await requireAdmin(request);
		const [definitions, instances, deckCards, auctions, packCards, wikipediaArticles] = await Promise.all([
			prisma.cardDefinition.count(),
			prisma.cardInstance.count(),
			prisma.deckCard.count(),
			prisma.auction.count(),
			prisma.packOpeningCard.count(),
			prisma.wikipediaArticle.count(),
		]);
		return { definitions, instances, deckCards, auctions, packCards, wikipediaArticles };
	});

	app.delete("/admin/cards/purge", async (request) => {
		const admin = await requireAdmin(request);
		const body = z
			.object({
				confirm: z.string().trim().min(1).max(255),
				reason: z.string().trim().min(5).max(500),
			})
			.parse(request.body);
		if (body.confirm !== "SUPPRIMER TOUTES LES CARTES") {
			throw Object.assign(new Error("Type SUPPRIMER TOUTES LES CARTES to confirm the catalogue purge"), { statusCode: 400 });
		}
		const before = await prisma.cardDefinition.count();
		const result = await purgeCardDefinitions();
		await prisma.auditLog.create({
			data: {
				actorUserId: admin.id,
				action: "CARD_CATALOG_PURGE",
				targetType: "CardDefinition",
				targetId: "all",
				reason: body.reason,
				before: { definitions: before },
				after: { definitions: result.definitions, instances: result.instances, deckCards: result.deckCards, auctions: result.auctions, packCards: result.packCards },
				metadata: { wikipediaArticlesPreserved: true },
			},
		});
		return { ok: true, ...result };
	});

	app.get("/admin/cards", async (request) => {
		await requireAdmin(request);
		const query = z
			.object({
				q: z.string().max(120).optional(),
				rarity: z.enum(["BASIC", "COMMON", "ULTRA_COMMON", "RARE", "ULTRA_RARE", "LEGENDARY", "MYTHIC"]).optional(),
				active: z.enum(["true", "false"]).optional(),
				page: z.coerce.number().int().min(1).default(1),
				limit: z.coerce.number().int().min(1).max(100).default(50),
			})
			.parse(request.query);
		const where: Prisma.CardDefinitionWhereInput = {
			...(query.q ? { article: { title: { contains: query.q, mode: "insensitive" } } } : {}),
			...(query.rarity ? { rarity: query.rarity } : {}),
			...(query.active !== undefined ? { active: query.active === "true" } : {}),
		};
		const [items, total] = await Promise.all([
			prisma.cardDefinition.findMany({
				where,
				skip: (query.page - 1) * query.limit,
				take: query.limit,
				orderBy: { updatedAt: "desc" },
				include: { article: true, _count: { select: { instances: true, packCards: true } } },
			}),
			prisma.cardDefinition.count({ where }),
		]);
		return jsonSafe({ items, total });
	});

	app.get("/admin/cards/:id", async (request) => {
		await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const definition = await prisma.cardDefinition.findUniqueOrThrow({ where: { id }, include: { article: true, _count: { select: { instances: true, packCards: true } } } });
		const [instances, recentPackCards, auditLogs] = await Promise.all([
			prisma.cardInstance.findMany({
				where: { cardDefinitionId: id },
				orderBy: { mintedAt: "desc" },
				take: 100,
				include: {
					owner: { select: { id: true, username: true, status: true } },
					auction: { select: { id: true, status: true, currentPrice: true, endsAt: true } },
					deckCard: { select: { deckId: true } },
				},
			}),
			prisma.packOpeningCard.findMany({
				where: { cardDefinitionId: id },
				orderBy: { packOpening: { createdAt: "desc" } },
				take: 50,
				include: { packOpening: { select: { id: true, userId: true, createdAt: true, bestRarity: true, user: { select: { username: true } } } } },
			}),
			prisma.auditLog.findMany({
				where: { targetType: "CardDefinition", targetId: id },
				orderBy: { createdAt: "desc" },
				take: 50,
				include: { actor: { select: { username: true } } },
			}),
		]);
		return jsonSafe({ definition, instances, recentPackCards, auditLogs });
	});

	app.post("/admin/cards/:id/grant", async (request) => {
		const admin = await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const body = z
			.object({
				userId: z.string().uuid().optional(),
				recipient: z.string().trim().min(2).max(255).optional(),
				quantity: z.number().int().min(1).max(25).default(1),
				reason: z.string().trim().min(5).max(500),
			})
			.refine((value) => Boolean(value.userId || value.recipient), { message: "A player is required" })
			.parse(request.body);
		const definition = await prisma.cardDefinition.findUniqueOrThrow({ where: { id }, include: { article: { select: { title: true } } } });
		const recipientUuid = body.recipient ? z.string().uuid().safeParse(body.recipient) : null;
		const user = body.userId
			? await prisma.user.findUniqueOrThrow({ where: { id: body.userId }, select: { id: true, username: true, status: true } })
			: recipientUuid?.success
				? await prisma.user.findUniqueOrThrow({ where: { id: recipientUuid.data }, select: { id: true, username: true, status: true } })
				: await prisma.user.findFirstOrThrow({
						where: { OR: [{ username: { equals: body.recipient!, mode: "insensitive" } }, { email: { equals: body.recipient!.toLocaleLowerCase("fr-FR") } }] },
						select: { id: true, username: true, status: true },
					});
		if (user.status === "DELETED") throw Object.assign(new Error("Cannot grant cards to a deleted account"), { statusCode: 409 });
		const ids = Array.from({ length: body.quantity }, () => randomUUID());
		await prisma.$transaction(async (tx) => {
			await tx.cardInstance.createMany({ data: ids.map((instanceId) => ({ id: instanceId, cardDefinitionId: id, ownerId: user.id })) });
			await tx.auditLog.create({
				data: {
					actorUserId: admin.id,
					action: "CARD_GRANT",
					targetType: "CardDefinition",
					targetId: id,
					reason: body.reason,
					after: { userId: user.id, quantity: body.quantity, instanceIds: ids, title: definition.article.title },
				},
			});
		});
		return { ok: true, created: ids.length, instanceIds: ids, userId: user.id };
	});

	app.patch("/admin/cards/:id", async (request) => {
		const admin = await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const change = z
			.object({
				rarityOverride: z.enum(["BASIC", "COMMON", "ULTRA_COMMON", "RARE", "ULTRA_RARE", "LEGENDARY", "MYTHIC"]).nullable().optional(),
				attackOverride: z.number().int().min(0).max(10000).nullable().optional(),
				defenseOverride: z.number().int().min(0).max(10000).nullable().optional(),
				baseValueOverride: z.coerce.bigint().positive().nullable().optional(),
				imageOverrideUrl: z.string().url().nullable().optional(),
				active: z.boolean().optional(),
				reason: z.string().min(5).max(500),
			})
			.parse(request.body);
		const before = await prisma.cardDefinition.findUniqueOrThrow({ where: { id } });
		const data = { ...change } as any;
		delete data.reason;
		if (change.rarityOverride !== undefined && change.rarityOverride !== null) data.rarity = change.rarityOverride;
		if (change.attackOverride !== undefined && change.attackOverride !== null) data.attack = change.attackOverride;
		if (change.defenseOverride !== undefined && change.defenseOverride !== null) data.defense = change.defenseOverride;
		if (change.baseValueOverride !== undefined && change.baseValueOverride !== null) {
			data.baseValue = change.baseValueOverride;
			data.marketValue = change.baseValueOverride;
		}
		if (data.attack !== undefined || data.defense !== undefined) {
			const attack = data.attack ?? before.attack;
			const defense = data.defense ?? before.defense;
			data.power = Math.min(10_000, Math.round(attack * 0.46 + defense * 0.46 + (1 - Math.abs(attack - defense) / 10_000) * 800));
		}
		const after = await prisma.cardDefinition.update({ where: { id }, data });
		await invalidateLibraryCache();
		await prisma.auditLog.create({
			data: {
				actorUserId: admin.id,
				action: "CARD_OVERRIDE",
				targetType: "CardDefinition",
				targetId: id,
				reason: change.reason,
				before: JSON.parse(JSON.stringify(before, (_k, v) => (typeof v === "bigint" ? v.toString() : v))),
				after: JSON.parse(JSON.stringify(after, (_k, v) => (typeof v === "bigint" ? v.toString() : v))),
			},
		});
		return jsonSafe(after);
	});

	app.delete("/admin/cards/:id", async (request) => {
		const admin = await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const body = z
			.object({
				confirm: z.string().trim().min(1).max(255),
				reason: z.string().trim().min(5).max(500),
			})
			.parse(request.body);
		const definition = await prisma.cardDefinition.findUniqueOrThrow({
			where: { id },
			include: { article: { select: { id: true, title: true } }, _count: { select: { instances: true, packCards: true } } },
		});
		if (body.confirm !== definition.article.title) {
			throw Object.assign(new Error("Type the exact card title to confirm deletion"), { statusCode: 400 });
		}
		const result = await purgeCardDefinitions([id]);
		await prisma.auditLog.create({
			data: {
				actorUserId: admin.id,
				action: "CARD_DELETE",
				targetType: "CardDefinition",
				targetId: id,
				reason: body.reason,
				before: {
					title: definition.article.title,
					rarity: definition.rarity,
					instances: definition._count.instances,
					packCards: definition._count.packCards,
				},
				after: { definitions: result.definitions, instances: result.instances, deckCards: result.deckCards, auctions: result.auctions, packCards: result.packCards },
				metadata: { wikipediaArticleId: definition.article.id, wikipediaArticlePreserved: true },
			},
		});
		return { ok: true, ...result };
	});

	app.post("/admin/cards/:id/recalculate", async (request) => {
		const admin = await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const card = await prisma.cardDefinition.findUniqueOrThrow({ where: { id }, include: { article: true } });
		const job = await getWikipediaQueue().add(
			"hydrate",
			{ title: card.article.title, requestedBy: admin.id, recalculateCardId: id },
			{ jobId: jobKey("recalc", `${id}:${Date.now()}`), removeOnComplete: 1000 }
		);
		return { queued: true, jobId: job.id };
	});

	app.get("/admin/settings", async (request) => {
		await requireAdmin(request);
		const [game, rarities, catalogAvailability, effectiveGame, demoPack] = await Promise.all([
			prisma.gameConfig.findMany({ orderBy: { key: "asc" } }),
			prisma.rarityConfig.findMany({ orderBy: { minScore: "asc" } }),
			prisma.cardDefinition.groupBy({ by: ["rarity"], where: { active: true }, _count: { _all: true } }),
			getRuntimeGameConfig(),
			getPublicDemoPack().catch(() => null),
		]);
		return jsonSafe({ game, effectiveGame, rarities, demoPack, catalogAvailability: Object.fromEntries(catalogAvailability.map((row) => [row.rarity, row._count._all])) });
	});

	app.post("/admin/demo-pack/reset", async (request) => {
		const admin = await requireAdmin(request);
		const body = z.object({ reason: z.string().trim().min(5).max(500) }).parse(request.body);
		const before = await getPublicDemoPack().catch(() => null);
		const after = await resetPublicDemoPack();

		await prisma.auditLog.create({
			data: {
				actorUserId: admin.id,
				action: "DEMO_PACK_RESET",
				targetType: "PublicDemoPack",
				targetId: "landing",
				reason: body.reason,
				...(before ? { before: { cards: before.cards.map((card) => card.title), generatedAt: before.generatedAt } as Prisma.InputJsonValue } : {}),
				after: { cards: after.cards.map((card) => card.title), generatedAt: after.generatedAt } as Prisma.InputJsonValue,
			},
		});

		return after;
	});

	app.put("/admin/settings/server-card-sale", async (request) => {
		const admin = await requireAdmin(request);
		const body = z
			.object({
				enabled: z.boolean(),
				discountPercent: z.number().int().min(0).max(99),
				reason: z.string().trim().min(5).max(500),
			})
			.parse(request.body);
		const keys = ["serverCardSaleEnabled", "serverCardSaleDiscountPercent"];
		const beforeRows = await prisma.gameConfig.findMany({ where: { key: { in: keys } }, select: { key: true, value: true } });
		const before = Object.fromEntries(beforeRows.map((row) => [row.key, row.value])) as Prisma.InputJsonValue;
		const after = { serverCardSaleEnabled: body.enabled, serverCardSaleDiscountPercent: body.discountPercent };

		await prisma.$transaction(async (tx) => {
			await tx.gameConfig.upsert({
				where: { key: "serverCardSaleEnabled" },
				create: { key: "serverCardSaleEnabled", value: body.enabled },
				update: { value: body.enabled, version: { increment: 1 } },
			});
			await tx.gameConfig.upsert({
				where: { key: "serverCardSaleDiscountPercent" },
				create: { key: "serverCardSaleDiscountPercent", value: body.discountPercent },
				update: { value: body.discountPercent, version: { increment: 1 } },
			});
			await tx.auditLog.create({
				data: {
					actorUserId: admin.id,
					action: "SERVER_CARD_SALE_CONFIG_UPDATE",
					targetType: "GameConfig",
					targetId: "server-card-sale",
					reason: body.reason,
					before,
					after: after as Prisma.InputJsonValue,
				},
			});
		});
		await invalidateGameConfigCache();
		return after;
	});

	app.put("/admin/settings/:key", async (request) => {
		const admin = await requireAdmin(request);
		const { key } = z.object({ key: z.string().min(2).max(80) }).parse(request.params);
		const body = z
			.object({ value: z.json().refine((candidate) => candidate !== null, "Configuration value cannot be null"), reason: z.string().trim().min(5).max(500) })
			.parse(request.body);
		const configValue = parseEditableGameConfigValue(key, body.value) as Prisma.InputJsonValue;
		const before = await prisma.gameConfig.findUnique({ where: { key } });
		const row = await prisma.gameConfig.upsert({ where: { key }, create: { key, value: configValue }, update: { value: configValue, version: { increment: 1 } } });
		await prisma.auditLog.create({
			data: {
				actorUserId: admin.id,
				action: "GAME_CONFIG_UPDATE",
				targetType: "GameConfig",
				targetId: row.id,
				reason: body.reason,
				...(before ? { before: { value: before.value } as Prisma.InputJsonValue } : {}),
				after: { value: row.value } as Prisma.InputJsonValue,
			},
		});
		await invalidateGameConfigCache();
		return row;
	});

	app.get("/admin/shop", async (request) => {
		await requireAdmin(request);
		const since24h = new Date(Date.now() - 86_400_000);
		const [catalog, purchases, spend, recent] = await Promise.all([
			getShopCatalog(),
			prisma.shopPurchase.count({ where: { createdAt: { gte: since24h } } }),
			prisma.shopPurchase.aggregate({ where: { createdAt: { gte: since24h } }, _sum: { totalPrice: true } }),
			prisma.shopPurchase.findMany({
				orderBy: { createdAt: "desc" },
				take: 20,
				select: {
					id: true,
					sku: true,
					productType: true,
					quantity: true,
					totalPrice: true,
					createdAt: true,
					user: { select: { username: true } },
				},
			}),
		]);
		return jsonSafe({ catalog, stats: { purchases24h: purchases, spent24h: spend._sum.totalPrice ?? 0n }, recent });
	});

	app.put("/admin/shop", async (request) => {
		const admin = await requireAdmin(request);
		const body = z.object({ catalog: shopCatalogSchema, reason: z.string().trim().min(5).max(500) }).parse(request.body);
		const before = await prisma.gameConfig.findUnique({ where: { key: "shopCatalog" } });
		const value = body.catalog as Prisma.InputJsonValue;
		const row = await prisma.gameConfig.upsert({
			where: { key: "shopCatalog" },
			create: { key: "shopCatalog", value },
			update: { value, version: { increment: 1 } },
		});
		await prisma.auditLog.create({
			data: {
				actorUserId: admin.id,
				action: "SHOP_CONFIG_UPDATE",
				targetType: "GameConfig",
				targetId: row.id,
				reason: body.reason,
				...(before ? { before: { value: before.value } as Prisma.InputJsonValue } : {}),
				after: { value: row.value } as Prisma.InputJsonValue,
			},
		});
		await Promise.all([invalidateShopCatalogCache(), invalidateGameConfigCache()]);
		return jsonSafe({ catalog: body.catalog });
	});

	app.get("/admin/economy", async (request) => {
		await requireAdmin(request);
		const query = z
			.object({
				window: z.enum(["1h", "24h", "7d"]).default("24h"),
				limit: z.coerce.number().int().min(5).max(50).default(20),
			})
			.parse(request.query);
		const windowMs = query.window === "1h" ? 3_600_000 : query.window === "7d" ? 604_800_000 : 86_400_000;
		const since = new Date(Date.now() - windowMs);
		const now = new Date();
		const [wallets, creditsIn, creditsOut, transactionTypes, sold, activeAuctions, overdueAuctions, recentTransactions, topCards] = await Promise.all([
			prisma.wallet.aggregate({ _sum: { balance: true }, _avg: { balance: true }, _count: { id: true } }),
			prisma.walletTransaction.aggregate({
				where: { createdAt: { gte: since }, amount: { gt: 0n } },
				_sum: { amount: true },
				_count: { id: true },
			}),
			prisma.walletTransaction.aggregate({
				where: { createdAt: { gte: since }, amount: { lt: 0n } },
				_sum: { amount: true },
				_count: { id: true },
			}),
			prisma.walletTransaction.groupBy({
				by: ["type"],
				where: { createdAt: { gte: since } },
				_sum: { amount: true },
				_count: { _all: true },
			}),
			prisma.auction.aggregate({
				where: { status: "SETTLED", settledAt: { gte: since }, winnerId: { not: null } },
				_avg: { currentPrice: true },
				_sum: { currentPrice: true },
				_count: { id: true },
			}),
			prisma.auction.count({ where: { status: "ACTIVE", endsAt: { gt: now } } }),
			prisma.auction.count({ where: { status: "ACTIVE", endsAt: { lte: now } } }),
			prisma.walletTransaction.findMany({
				where: { createdAt: { gte: since } },
				orderBy: { createdAt: "desc" },
				take: query.limit,
				select: {
					id: true,
					amount: true,
					balanceBefore: true,
					balanceAfter: true,
					type: true,
					originType: true,
					originId: true,
					createdAt: true,
					wallet: { select: { user: { select: { id: true, username: true } } } },
				},
			}),
			prisma.cardDefinition.findMany({
				orderBy: { marketValue: "desc" },
				take: 8,
				select: {
					id: true,
					rarity: true,
					marketValue: true,
					lastPrice: true,
					avgPrice24h: true,
					article: { select: { title: true } },
					_count: { select: { instances: true } },
				},
			}),
		]);
		return jsonSafe({
			window: query.window,
			mass: wallets._sum.balance ?? 0n,
			averageBalance: wallets._avg.balance ?? 0,
			walletCount: wallets._count.id,
			created: creditsIn._sum.amount ?? 0n,
			spentOrHeld: -(creditsOut._sum.amount ?? 0n),
			transactionCount: creditsIn._count.id + creditsOut._count.id,
			transactionTypes: transactionTypes.map((row) => ({ type: row.type, count: row._count._all, net: row._sum.amount ?? 0n })).sort((a, b) => b.count - a.count),
			sales: sold,
			activeAuctions,
			overdueAuctions,
			recentTransactions,
			topCards,
		});
	});

	app.get("/admin/auctions", async (request) => {
		await requireAdmin(request);
		const query = z
			.object({
				q: z.string().trim().min(2).max(120).optional(),
				status: z.enum(["ACTIVE", "ENDED", "CANCELLED", "SETTLED"]).optional(),
				page: z.coerce.number().int().min(1).default(1),
				limit: z.coerce.number().int().min(10).max(100).default(30),
			})
			.parse(request.query);
		const q = query.q?.trim();
		const qId = q && z.string().uuid().safeParse(q).success ? q : null;
		const where: Prisma.AuctionWhereInput = {
			...(query.status ? { status: query.status } : {}),
			...(qId
				? { id: qId }
				: q
					? {
							OR: [
								{ seller: { username: { contains: q, mode: "insensitive" } } },
								{ winner: { username: { contains: q, mode: "insensitive" } } },
								{ cardInstance: { definition: { article: { title: { contains: q, mode: "insensitive" } } } } },
							],
						}
					: {}),
		};
		const now = new Date();
		const since24h = new Date(Date.now() - 86_400_000);
		const [pagedItems, statusCounts24h, activeNow, overdue, bids24h] = await Promise.all([
			prisma.auction.findMany({
				where,
				skip: (query.page - 1) * query.limit,
				take: query.limit + 1,
				orderBy: { createdAt: "desc" },
				select: {
					id: true,
					startingPrice: true,
					currentPrice: true,
					minimumIncrement: true,
					status: true,
					endsAt: true,
					settledAt: true,
					extensionCount: true,
					createdAt: true,
					seller: { select: { id: true, username: true } },
					winner: { select: { id: true, username: true } },
					cardInstance: { select: { id: true, definition: { select: { rarity: true, article: { select: { title: true } } } } } },
					_count: { select: { bids: true } },
				},
			}),
			prisma.auction.groupBy({ by: ["status"], where: { createdAt: { gte: since24h } }, _count: { _all: true } }),
			prisma.auction.count({ where: { status: "ACTIVE", endsAt: { gt: now } } }),
			prisma.auction.count({ where: { status: "ACTIVE", endsAt: { lte: now } } }),
			prisma.auctionBid.count({ where: { createdAt: { gte: since24h } } }),
		]);
		const hasMore = pagedItems.length > query.limit;
		const items = hasMore ? pagedItems.slice(0, query.limit) : pagedItems;
		return jsonSafe({
			items,
			page: query.page,
			limit: query.limit,
			hasMore,
			summary: {
				statuses24h: Object.fromEntries(statusCounts24h.map((row) => [row.status, row._count._all])),
				activeNow,
				overdue,
				bids24h,
			},
		});
	});

	app.get("/admin/auctions/:id", async (request) => {
		await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const auction = await prisma.auction.findUniqueOrThrow({
			where: { id },
			select: {
				id: true,
				startingPrice: true,
				currentPrice: true,
				minimumIncrement: true,
				status: true,
				endsAt: true,
				settledAt: true,
				extensionCount: true,
				createdAt: true,
				seller: { select: { id: true, username: true } },
				winner: { select: { id: true, username: true } },
				cardInstance: {
					select: {
						id: true,
						definition: { select: { rarity: true, article: { select: { title: true } } } },
					},
				},
				_count: { select: { bids: true } },
				bids: {
					orderBy: { createdAt: "desc" },
					take: 100,
					select: {
						id: true,
						amount: true,
						createdAt: true,
						bidder: { select: { id: true, username: true } },
					},
				},
			},
		});
		return jsonSafe({ ...auction, bidsTruncated: auction._count.bids > auction.bids.length });
	});
	app.get("/admin/guilds", async (request) => {
		await requireAdmin(request);
		return jsonSafe(
			await prisma.guild.findMany({ orderBy: { createdAt: "desc" }, take: 100, include: { owner: { select: { username: true } }, _count: { select: { members: true } } } })
		);
	});
	app.get("/admin/guilds/:id/members", async (request) => {
		await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		return prisma.guildMember.findMany({
			where: { guildId: id },
			orderBy: { joinedAt: "asc" },
			select: { id: true, userId: true, role: true, joinedAt: true, user: { select: { username: true, status: true, level: true } } },
		});
	});
	app.patch("/admin/guilds/:id/members/:memberId", async (request) => {
		const admin = await requireAdmin(request);
		const { id, memberId } = z.object({ id: z.string().uuid(), memberId: z.string().uuid() }).parse(request.params);
		const body = z.object({ role: z.enum(["MEMBER", "OFFICER"]), reason: z.string().trim().min(5).max(500) }).parse(request.body);
		const before = await prisma.guildMember.findUniqueOrThrow({ where: { id: memberId } });
		if (before.guildId !== id || before.role === "OWNER") throw Object.assign(new Error("This membership cannot be changed"), { statusCode: 409 });
		const after = await prisma.guildMember.update({ where: { id: memberId }, data: { role: body.role } });
		await prisma.auditLog.create({
			data: {
				actorUserId: admin.id,
				action: "GUILD_MEMBER_ROLE",
				targetType: "GuildMember",
				targetId: memberId,
				reason: body.reason,
				before: { role: before.role },
				after: { role: after.role },
			},
		});
		return after;
	});
	app.delete("/admin/guilds/:id/members/:memberId", async (request) => {
		const admin = await requireAdmin(request);
		const { id, memberId } = z.object({ id: z.string().uuid(), memberId: z.string().uuid() }).parse(request.params);
		const body = z.object({ reason: z.string().trim().min(5).max(500) }).parse(request.body);
		const member = await prisma.guildMember.findUniqueOrThrow({ where: { id: memberId } });
		if (member.guildId !== id || member.role === "OWNER") throw Object.assign(new Error("The guild owner cannot be removed"), { statusCode: 409 });
		await prisma.guildMember.delete({ where: { id: memberId } });
		await prisma.auditLog.create({
			data: {
				actorUserId: admin.id,
				action: "GUILD_MEMBER_REMOVE",
				targetType: "GuildMember",
				targetId: memberId,
				reason: body.reason,
				before: { guildId: id, userId: member.userId, role: member.role },
			},
		});
		return { ok: true };
	});
	app.post("/admin/guilds/:id/transfer", async (request) => {
		const admin = await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const body = z.object({ memberId: z.string().uuid(), reason: z.string().trim().min(5).max(500) }).parse(request.body);
		return prisma.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM "Guild" WHERE id = ${id}::uuid FOR UPDATE`;
			const guild = await tx.guild.findUniqueOrThrow({ where: { id } });
			const nextOwner = await tx.guildMember.findUniqueOrThrow({ where: { id: body.memberId } });
			if (nextOwner.guildId !== id || nextOwner.userId === guild.ownerId) throw Object.assign(new Error("Select another member of this guild"), { statusCode: 409 });
			await tx.guildMember.updateMany({ where: { guildId: id, role: "OWNER" }, data: { role: "MEMBER" } });
			await tx.guildMember.update({ where: { id: nextOwner.id }, data: { role: "OWNER" } });
			const after = await tx.guild.update({ where: { id }, data: { ownerId: nextOwner.userId } });
			await tx.auditLog.create({
				data: {
					actorUserId: admin.id,
					action: "GUILD_OWNER_TRANSFER",
					targetType: "Guild",
					targetId: id,
					reason: body.reason,
					before: { ownerId: guild.ownerId },
					after: { ownerId: nextOwner.userId },
				},
			});
			return jsonSafe(after);
		});
	});
	app.patch("/admin/guilds/:id", async (request) => {
		const admin = await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const body = z
			.object({
				name: z.string().trim().min(3).max(80).optional(),
				description: z.string().trim().max(500).nullable().optional(),
				active: z.boolean().optional(),
				reason: z.string().trim().min(5).max(500),
			})
			.parse(request.body);
		const before = await prisma.guild.findUniqueOrThrow({ where: { id }, select: { name: true, description: true, active: true } });
		const after = await prisma.guild.update({
			where: { id },
			data: {
				...(body.name !== undefined ? { name: body.name } : {}),
				...(body.description !== undefined ? { description: body.description } : {}),
				...(body.active !== undefined ? { active: body.active } : {}),
			},
			select: { name: true, description: true, active: true },
		});
		await prisma.auditLog.create({ data: { actorUserId: admin.id, action: "GUILD_UPDATE", targetType: "Guild", targetId: id, reason: body.reason, before, after } });
		return after;
	});
	app.put("/admin/rarities", async (request) => {
		const admin = await requireAdmin(request);
		const body = z
			.object({
				rates: z.record(z.enum(["BASIC", "COMMON", "ULTRA_COMMON", "RARE", "ULTRA_RARE", "LEGENDARY", "MYTHIC"]), z.number().min(0).max(100)),
				reason: z.string().trim().min(5).max(500),
			})
			.parse(request.body);
		const before = await prisma.rarityConfig.findMany();
		const rates = Object.fromEntries(before.map((row) => [row.rarity, body.rates[row.rarity] ?? row.dropRate])) as Record<(typeof before)[number]["rarity"], number>;
		validateDropRates(rates);
		await prisma.$transaction(async (tx) => {
			for (const row of before) await tx.rarityConfig.update({ where: { rarity: row.rarity }, data: { dropRate: rates[row.rarity] } });
			await tx.auditLog.create({
				data: {
					actorUserId: admin.id,
					action: "DROP_RATES_UPDATE",
					targetType: "RarityConfig",
					targetId: "all",
					reason: body.reason,
					before: Object.fromEntries(before.map((row) => [row.rarity, row.dropRate])),
					after: rates,
				},
			});
		});
		await invalidateGameConfigCache();
		return { rates };
	});
	app.get("/admin/battles", async (request) => {
		await requireAdmin(request);
		const query = z
			.object({
				q: z.string().trim().min(2).max(120).optional(),
				status: z.enum(["PENDING", "ACCEPTED", "ACTIVE", "COMPLETED", "CANCELLED", "FORFEITED"]).optional(),
				page: z.coerce.number().int().min(1).default(1),
				limit: z.coerce.number().int().min(10).max(100).default(30),
			})
			.parse(request.query);
		const q = query.q?.trim();
		const qId = q && z.string().uuid().safeParse(q).success ? q : null;
		const where: Prisma.BattleWhereInput = {
			...(query.status ? { status: query.status } : {}),
			...(qId
				? { id: qId }
				: q
					? {
							OR: [{ challenger: { username: { contains: q, mode: "insensitive" } } }, { opponent: { username: { contains: q, mode: "insensitive" } } }],
						}
					: {}),
		};
		const since24h = new Date(Date.now() - 86_400_000);
		const staleBefore = new Date(Date.now() - 20 * 60_000);
		const [pagedItems, statuses24h, currentStatuses, created24h, staleActive] = await Promise.all([
			prisma.battle.findMany({
				where,
				skip: (query.page - 1) * query.limit,
				take: query.limit + 1,
				orderBy: { createdAt: "desc" },
				select: {
					id: true,
					status: true,
					battleEngineVersion: true,
					challengerScore: true,
					opponentScore: true,
					winnerId: true,
					createdAt: true,
					acceptedAt: true,
					completedAt: true,
					challenger: { select: { id: true, username: true } },
					opponent: { select: { id: true, username: true } },
					_count: { select: { turns: true } },
				},
			}),
			prisma.battle.groupBy({ by: ["status"], where: { createdAt: { gte: since24h } }, _count: { _all: true } }),
			prisma.battle.groupBy({
				by: ["status"],
				where: { status: { in: ["PENDING", "ACCEPTED", "ACTIVE"] } },
				_count: { _all: true },
			}),
			prisma.battle.count({ where: { createdAt: { gte: since24h } } }),
			prisma.battle.count({ where: { status: "ACTIVE", acceptedAt: { lte: staleBefore } } }),
		]);
		const hasMore = pagedItems.length > query.limit;
		const items = hasMore ? pagedItems.slice(0, query.limit) : pagedItems;
		return jsonSafe({
			items,
			page: query.page,
			limit: query.limit,
			hasMore,
			summary: {
				statuses24h: Object.fromEntries(statuses24h.map((row) => [row.status, row._count._all])),
				currentStatuses: Object.fromEntries(currentStatuses.map((row) => [row.status, row._count._all])),
				created24h,
				staleActive,
			},
		});
	});

	app.get("/admin/battles/:id", async (request) => {
		await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		return jsonSafe(
			await prisma.battle.findUniqueOrThrow({
				where: { id },
				select: {
					id: true,
					status: true,
					seed: true,
					battleEngineVersion: true,
					challengerScore: true,
					opponentScore: true,
					winnerId: true,
					createdAt: true,
					acceptedAt: true,
					completedAt: true,
					challenger: { select: { id: true, username: true } },
					opponent: { select: { id: true, username: true } },
					players: { select: { userId: true, user: { select: { username: true } }, deck: { select: { id: true, name: true } } } },
					turns: { orderBy: { turn: "asc" }, select: { id: true, turn: true, actions: true, result: true, createdAt: true } },
				},
			})
		);
	});

	app.post("/admin/battles/:id/cancel", async (request) => {
		const admin = await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const { reason } = z.object({ reason: z.string().trim().min(5).max(500) }).parse(request.body);
		const cancelled = await prisma.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM "Battle" WHERE id = ${id}::uuid FOR UPDATE`;
			const before = await tx.battle.findUniqueOrThrow({
				where: { id },
				include: { _count: { select: { turns: true } } },
			});
			if (["COMPLETED", "CANCELLED", "FORFEITED"].includes(before.status)) {
				throw Object.assign(new Error("This battle can no longer be cancelled"), { statusCode: 409 });
			}
			const after = await tx.battle.update({ where: { id }, data: { status: "CANCELLED", completedAt: new Date() } });
			await tx.auditLog.create({
				data: {
					actorUserId: admin.id,
					action: "BATTLE_CANCEL",
					targetType: "Battle",
					targetId: id,
					reason,
					before: { status: before.status },
					after: { status: after.status },
				},
			});
			return {
				challengerId: before.challengerId,
				opponentId: before.opponentId,
				nextTurn: before._count.turns + 1,
			};
		});
		const turnKey = `battle:${id}:turn:${cancelled.nextTurn}:actions`;
		await Promise.allSettled([
			redis.del(turnKey, `${turnKey}:lock`),
			createNotification({
				userId: cancelled.challengerId,
				type: "BATTLE_CANCELLED",
				title: "Combat interrompu",
				body: "Un administrateur a interrompu ce duel. Aucun résultat n’a été attribué.",
				metadata: { battleId: id },
			}),
			createNotification({
				userId: cancelled.opponentId,
				type: "BATTLE_CANCELLED",
				title: "Combat interrompu",
				body: "Un administrateur a interrompu ce duel. Aucun résultat n’a été attribué.",
				metadata: { battleId: id },
			}),
		]);
		emitToBattle(id, "battle:update", { status: "CANCELLED" });
		return { ok: true };
	});
	app.post("/admin/auctions/:id/cancel", async (request) => {
		const admin = await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const { reason } = z.object({ reason: z.string().trim().min(5).max(500) }).parse(request.body);
		await cancelAuction(id);
		await prisma.auditLog.create({ data: { actorUserId: admin.id, action: "AUCTION_CANCEL", targetType: "Auction", targetId: id, reason } });
		return { ok: true };
	});
	app.post("/admin/auctions/:id/settle", async (request) => {
		const admin = await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const { reason } = z.object({ reason: z.string().trim().min(5).max(500) }).parse(request.body);
		const before = await prisma.auction.findUniqueOrThrow({ where: { id }, select: { status: true, endsAt: true } });
		if (before.status !== "ACTIVE" || before.endsAt > new Date()) {
			throw Object.assign(new Error("Only overdue active auctions can be settled manually"), { statusCode: 409 });
		}
		const after = await settleAuction(id);
		await prisma.auditLog.create({
			data: {
				actorUserId: admin.id,
				action: "AUCTION_SETTLE_MANUAL",
				targetType: "Auction",
				targetId: id,
				reason,
				before: { status: before.status, endsAt: before.endsAt.toISOString() },
				after: { status: after.status, settledAt: after.settledAt?.toISOString() ?? null },
			},
		});
		return jsonSafe({ ok: true, auction: after });
	});
	app.get("/admin/jobs", async (request) => {
		await requireAdmin(request);
		const wikipedia = getWikipediaQueue();
		const auctionQueue = getAuctionQueue();
		const maintenanceQueue = getMaintenanceQueue();
		const battleQueue = getBattleQueue();
		const [wiki, auction, maintenance, battleArena] = await Promise.all([
			wikipedia.getJobCounts(),
			auctionQueue.getJobCounts(),
			maintenanceQueue.getJobCounts(),
			battleQueue.getJobCounts(),
		]);
		const [failed, completedWikipedia] = await Promise.all([
			Promise.all([wikipedia.getFailed(0, 25), auctionQueue.getFailed(0, 25), maintenanceQueue.getFailed(0, 25), battleQueue.getFailed(0, 25)]),
			wikipedia.getCompleted(0, 14),
		]);
		return {
			counts: { wikipedia: wiki, auction, maintenance, "battle-arena": battleArena },
			failed: failed.flat().map((job) => ({ id: job.id, queue: job.queueName, name: job.name, failedReason: job.failedReason, timestamp: job.timestamp })),
			recentWikipedia: completedWikipedia.map((job) => ({
				id: job.id,
				name: job.name,
				timestamp: job.timestamp,
				finishedOn: job.finishedOn,
				result: job.returnvalue ?? null,
			})),
		};
	});
	app.post("/admin/jobs/:queue/:id/retry", async (request) => {
		const admin = await requireAdmin(request);
		const { queue, id } = z.object({ queue: z.enum(["wikipedia", "auction", "maintenance", "battle-arena"]), id: z.string().min(1).max(250) }).parse(request.params);
		const { reason } = z.object({ reason: z.string().trim().min(5).max(500) }).parse(request.body);
		const selectedQueue =
			queue === "wikipedia" ? getWikipediaQueue() : queue === "auction" ? getAuctionQueue() : queue === "battle-arena" ? getBattleQueue() : getMaintenanceQueue();
		const job = await selectedQueue.getJob(id);
		if (!job || (await job.getState()) !== "failed") throw Object.assign(new Error("Job is not failed or no longer exists"), { statusCode: 409 });
		await job.retry();
		await prisma.auditLog.create({ data: { actorUserId: admin.id, action: "JOB_RETRY", targetType: "Job", targetId: id, reason, after: { queue, name: job.name } } });
		return { queued: true };
	});

	app.get("/admin/audit-logs", async (request) => {
		await requireAdmin(request);
		return jsonSafe(await prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 250, include: { actor: { select: { username: true } } } }));
	});
}
