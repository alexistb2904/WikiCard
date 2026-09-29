import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { jsonSafe } from "../lib/json.js";
import { RATE_LIMITS } from "../lib/rate-limit.js";
import { requireUser } from "../services/auth.service.js";
import { createNotification } from "../services/notification.service.js";
import { guildWeekPeriod, guildWeeklyQuests, recordGuildActivityTx } from "../services/guild-competition.service.js";
import { sendPushNotification } from "../services/push.service.js";

export async function guildRoutes(app: FastifyInstance) {
	app.get("/guilds/me", async (request) => {
		const user = await requireUser(request);
		return prisma.guildMember.findUnique({
			where: { userId: user.id },
			include: { guild: { select: { id: true, name: true, tag: true, active: true, description: true, level: true, xp: true, power: true } } },
		});
	});

	app.get("/guild-invitations", async (request) => {
		const user = await requireUser(request);
		return prisma.guildInvitation.findMany({
			where: { inviteeId: user.id, status: "PENDING", expiresAt: { gt: new Date() } },
			orderBy: { createdAt: "desc" },
			include: { guild: { select: { name: true, tag: true } }, inviter: { select: { username: true } } },
		});
	});

	app.get("/guilds", { config: { rateLimit: RATE_LIMITS.heavyRead } }, async (request) => {
		await requireUser(request);
		return jsonSafe(
			await prisma.guild.findMany({
				where: { active: true },
				orderBy: [{ power: "desc" }, { xp: "desc" }],
				take: 100,
				include: { _count: { select: { members: true } }, owner: { select: { username: true } } },
			})
		);
	});

	app.get("/guilds/:id", { config: { rateLimit: RATE_LIMITS.heavyRead } }, async (request) => {
		await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const guild = await prisma.guild.findFirstOrThrow({
			where: { id, active: true },
			include: {
				owner: { select: { username: true } },
				members: {
					orderBy: [{ role: "asc" }, { joinedAt: "asc" }],
					select: {
						id: true,
						role: true,
						joinedAt: true,
						user: {
							select: {
								username: true,
								avatarUrl: true,
								publicAvatarVisible: true,
								level: true,
								xp: true,
								wins: true,
								losses: true,
								_count: { select: { cards: { where: { recycledAt: null } }, decks: true } },
							},
						},
					},
				},
			},
		});
		return jsonSafe({
			...guild,
			members: guild.members.map(({ user, ...membership }) => {
				const { publicAvatarVisible, ...publicUser } = user;
				return {
					...membership,
					user: { ...publicUser, avatarUrl: publicAvatarVisible ? publicUser.avatarUrl : null },
				};
			}),
		});
	});

	app.get("/guilds/:id/members/:username", { config: { rateLimit: RATE_LIMITS.heavyRead } }, async (request) => {
		const viewer = await requireUser(request);
		const { id, username } = z.object({ id: z.string().uuid(), username: z.string().min(3).max(24) }).parse(request.params);
		const query = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(48).default(24) }).parse(request.query);
		const viewerMembership = await prisma.guildMember.findUnique({ where: { userId: viewer.id } });
		if (!viewerMembership || viewerMembership.guildId !== id) throw Object.assign(new Error("Guild member access required"), { statusCode: 403 });
		const target = await prisma.guildMember.findFirst({
			where: { guildId: id, user: { username: { equals: username, mode: "insensitive" } } },
			select: {
				role: true,
				joinedAt: true,
				user: { select: { id: true, username: true, avatarUrl: true, role: true, level: true, xp: true, wins: true, losses: true, createdAt: true } },
			},
		});
		if (!target) throw Object.assign(new Error("Guild member not found"), { statusCode: 404 });
		const [copies, distinct, decks, cards, cardTotal] = await Promise.all([
			prisma.cardInstance.count({ where: { ownerId: target.user.id, recycledAt: null } }),
			prisma.cardInstance.groupBy({ by: ["cardDefinitionId"], where: { ownerId: target.user.id, recycledAt: null }, _count: true }),
			prisma.deck.findMany({
				where: { userId: target.user.id },
				orderBy: [{ active: "desc" }, { updatedAt: "desc" }],
				select: {
					id: true,
					name: true,
					active: true,
					cards: {
						orderBy: { slot: "asc" },
						select: {
							slot: true,
							cardInstance: {
								select: {
									id: true,
									serialNumber: true,
									definition: { select: { id: true, rarity: true, attack: true, defense: true, power: true, article: { select: { title: true, imageUrl: true } } } },
								},
							},
						},
					},
				},
			}),
			prisma.cardInstance.findMany({
				where: { ownerId: target.user.id, recycledAt: null },
				orderBy: [{ mintedAt: "desc" }, { id: "asc" }],
				skip: (query.page - 1) * query.limit,
				take: query.limit,
				select: {
					id: true,
					serialNumber: true,
					favorite: true,
					status: true,
					definition: {
						select: {
							id: true,
							rarity: true,
							attack: true,
							defense: true,
							power: true,
							imageOverrideUrl: true,
							article: { select: { title: true, description: true, imageUrl: true, url: true, tags: true, avgDailyViews90d: true, avgDailyViews365d: true } },
						},
					},
				},
			}),
			prisma.cardInstance.count({ where: { ownerId: target.user.id, recycledAt: null } }),
		]);
		return jsonSafe({
			...target,
			user: { ...target.user, collection: { copies, discovered: distinct.length }, winRatio: target.user.wins + target.user.losses === 0 ? 0 : target.user.wins / (target.user.wins + target.user.losses) },
			decks,
			cards: { items: cards, total: cardTotal, page: query.page, pages: Math.ceil(cardTotal / query.limit) },
		});
	});


	app.get("/guilds/:id/competition", { config: { rateLimit: RATE_LIMITS.heavyRead } }, async (request) => {
		await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const now = new Date();
		const period = guildWeekPeriod(now);
		const guild = await prisma.guild.findFirst({ where: { id, active: true }, select: { id: true } });
		if (!guild) throw Object.assign(new Error("Guild not found"), { statusCode: 404 });

		const [score, progress] = await Promise.all([
			prisma.guildWeeklyScore.findUnique({ where: { guildId_periodKey: { guildId: id, periodKey: period.key } } }),
			prisma.guildWeeklyQuestProgress.findMany({ where: { guildId: id, periodKey: period.key } }),
		]);
		const progressByKey = new Map(progress.map((item) => [item.questKey, item]));
		const quests = guildWeeklyQuests(now).map((quest) => {
			const state = progressByKey.get(quest.key);
			return {
				...quest,
				progress: Math.min(quest.target, state?.progress ?? 0),
				completedAt: state?.completedAt ?? null,
				completed: Boolean(state?.completedAt),
			};
		});

		return {
			period: { key: period.key, startsAt: period.startsAt, endsAt: period.endsAt },
			points: {
				victory: score?.victoryPoints ?? 0,
				victoryCount: score?.victoryCount ?? 0,
				sales: score?.salePoints ?? 0,
				saleCount: score?.saleCount ?? 0,
				community: score?.communityPoints ?? 0,
				communityCount: score?.communityCount ?? 0,
				quests: score?.questPoints ?? 0,
				total: score?.totalPoints ?? 0,
			},
			quests,
			reward: { packsPerMember: 20, awardedOnce: true },
		};
	});

	app.get("/guilds/:id/wishlist", { config: { rateLimit: RATE_LIMITS.heavyRead } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const membership = await prisma.guildMember.findFirst({ where: { guildId: id, userId: user.id }, select: { id: true } });
		if (!membership) throw Object.assign(new Error("Guild member access required"), { statusCode: 403 });

		const dayKey = new Date().toISOString().slice(0, 10);
		const [items, giftToday] = await Promise.all([
			prisma.guildWishlistItem.findMany({
				where: { guildId: id, fulfilledAt: null },
				orderBy: { createdAt: "desc" },
				take: 200,
				include: {
					requester: { select: { id: true, username: true, avatarUrl: true, level: true } },
					definition: {
						select: {
							id: true,
							rarity: true,
							power: true,
							article: { select: { title: true, imageUrl: true } },
						},
					},
				},
			}),
			prisma.guildCardGift.findUnique({ where: { senderId_dayKey: { senderId: user.id, dayKey } }, select: { id: true } }),
		]);

		const definitionIds = [...new Set(items.filter((item) => item.userId !== user.id).map((item) => item.cardDefinitionId))];
		const owned = definitionIds.length
			? await prisma.cardInstance.findMany({
					where: { ownerId: user.id, status: "AVAILABLE", cardDefinitionId: { in: definitionIds } },
					distinct: ["cardDefinitionId"],
					select: { cardDefinitionId: true },
				})
			: [];
		const ownedDefinitionIds = new Set(owned.map((item) => item.cardDefinitionId));

		return jsonSafe({
			giftAvailableToday: !giftToday,
			dailyGiftLimit: 1,
			items: items.map((item) => ({
				...item,
				mine: item.userId === user.id,
				canGift: item.userId !== user.id && !giftToday && ownedDefinitionIds.has(item.cardDefinitionId),
			})),
		});
	});

	app.get("/guilds/:id/wishlist/catalog", { config: { rateLimit: RATE_LIMITS.heavyRead } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const { q } = z.object({ q: z.string().trim().min(2).max(80) }).parse(request.query);
		const membership = await prisma.guildMember.findFirst({ where: { guildId: id, userId: user.id }, select: { id: true } });
		if (!membership) throw Object.assign(new Error("Guild member access required"), { statusCode: 403 });

		return prisma.cardDefinition.findMany({
			where: {
				active: true,
				article: { title: { contains: q, mode: "insensitive" } },
			},
			orderBy: [{ rarityScore: "desc" }, { id: "asc" }],
			take: 20,
			select: {
				id: true,
				rarity: true,
				power: true,
				article: { select: { title: true, imageUrl: true } },
			},
		});
	});

	app.post("/guilds/:id/wishlist", { config: { rateLimit: RATE_LIMITS.guildWrite } }, async (request, reply) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const { cardDefinitionId } = z.object({ cardDefinitionId: z.string().uuid() }).parse(request.body);
		const membership = await prisma.guildMember.findFirst({ where: { guildId: id, userId: user.id }, select: { id: true } });
		if (!membership) throw Object.assign(new Error("Guild member access required"), { statusCode: 403 });
		const definition = await prisma.cardDefinition.findFirst({ where: { id: cardDefinitionId, active: true }, select: { id: true } });
		if (!definition) throw Object.assign(new Error("Card not found"), { statusCode: 404 });
		const existing = await prisma.guildWishlistItem.findFirst({
			where: { guildId: id, userId: user.id, cardDefinitionId, fulfilledAt: null },
			select: { id: true },
		});
		if (existing) throw Object.assign(new Error("Cette carte est déjà dans votre liste de souhaits."), { statusCode: 409 });
		const item = await prisma.guildWishlistItem.create({ data: { guildId: id, userId: user.id, cardDefinitionId } });
		reply.code(201).send(item);
	});

	app.delete("/guilds/:id/wishlist/:wishlistId", { config: { rateLimit: RATE_LIMITS.guildWrite } }, async (request) => {
		const user = await requireUser(request);
		const { id, wishlistId } = z.object({ id: z.string().uuid(), wishlistId: z.string().uuid() }).parse(request.params);
		const membership = await prisma.guildMember.findFirst({ where: { guildId: id, userId: user.id }, select: { id: true } });
		if (!membership) throw Object.assign(new Error("Guild member access required"), { statusCode: 403 });
		const deleted = await prisma.guildWishlistItem.deleteMany({ where: { id: wishlistId, guildId: id, userId: user.id, fulfilledAt: null } });
		if (deleted.count !== 1) throw Object.assign(new Error("Souhait introuvable ou déjà exaucé."), { statusCode: 404 });
		return { ok: true };
	});

	app.post("/guilds/:id/wishlist/:wishlistId/gift", { config: { rateLimit: RATE_LIMITS.guildWrite } }, async (request) => {
		const user = await requireUser(request);
		const { id, wishlistId } = z.object({ id: z.string().uuid(), wishlistId: z.string().uuid() }).parse(request.params);
		const dayKey = new Date().toISOString().slice(0, 10);

		const gift = await prisma.$transaction(
			async (tx) => {
				const membership = await tx.guildMember.findFirst({ where: { guildId: id, userId: user.id }, select: { id: true } });
				if (!membership) throw Object.assign(new Error("Guild member access required"), { statusCode: 403 });

				await tx.$queryRaw`SELECT "id" FROM "GuildWishlistItem" WHERE "id" = ${wishlistId}::uuid FOR UPDATE`;
				const wish = await tx.guildWishlistItem.findUnique({
					where: { id: wishlistId },
					include: {
						requester: { select: { id: true, username: true } },
						definition: { select: { id: true, article: { select: { title: true } } } },
					},
				});
				if (!wish || wish.guildId !== id || wish.fulfilledAt) throw Object.assign(new Error("Ce souhait n'est plus disponible."), { statusCode: 409 });
				if (wish.userId === user.id) throw Object.assign(new Error("Vous ne pouvez pas exaucer votre propre souhait."), { statusCode: 400 });
				const recipientMembership = await tx.guildMember.findFirst({ where: { guildId: id, userId: wish.userId }, select: { id: true } });
				if (!recipientMembership) throw Object.assign(new Error("Le membre n'appartient plus à cette guilde."), { statusCode: 409 });

				const alreadyGifted = await tx.guildCardGift.findUnique({ where: { senderId_dayKey: { senderId: user.id, dayKey } }, select: { id: true } });
				if (alreadyGifted) throw Object.assign(new Error("Vous avez déjà offert une carte aujourd'hui. Limite : 1 don par jour."), { statusCode: 409 });

				const card = await tx.cardInstance.findFirst({
					where: { ownerId: user.id, cardDefinitionId: wish.cardDefinitionId, status: "AVAILABLE" },
					orderBy: { mintedAt: "asc" },
					select: { id: true },
				});
				if (!card) throw Object.assign(new Error("Vous ne possédez plus d'exemplaire disponible de cette carte."), { statusCode: 409 });

				await tx.profileShowcaseSlot.deleteMany({ where: { cardInstanceId: card.id } });
				const moved = await tx.cardInstance.updateMany({
					where: { id: card.id, ownerId: user.id, status: "AVAILABLE" },
					data: { ownerId: wish.userId, favorite: false },
				});
				if (moved.count !== 1) throw Object.assign(new Error("La carte vient d'être utilisée ailleurs. Réessayez."), { statusCode: 409 });

				const created = await tx.guildCardGift.create({
					data: {
						guildId: id,
						senderId: user.id,
						recipientId: wish.userId,
						cardInstanceId: card.id,
						cardDefinitionId: wish.cardDefinitionId,
						wishlistItemId: wish.id,
						dayKey,
					},
				});
				await tx.guildWishlistItem.update({ where: { id: wish.id }, data: { fulfilledById: user.id, fulfilledAt: new Date() } });
				await recordGuildActivityTx(tx, {
					userId: user.id,
					type: "GUILD_CARD_GIFT",
					idempotencyKey: `guild-card-gift:${created.id}`,
				});
				await tx.notification.create({
					data: {
						userId: wish.userId,
						type: "GUILD_WISH_FULFILLED",
						title: "Souhait exaucé",
						body: `@${user.username} vous a offert « ${wish.definition.article.title} » via votre guilde.`,
						metadata: { guildId: id, wishlistItemId: wish.id, giftId: created.id },
					},
				});
				return { ...created, cardTitle: wish.definition.article.title, recipient: wish.requester.username };
			},
			{ isolationLevel: "Serializable" }
		);
		void sendPushNotification(gift.recipientId, {
			title: "Souhait exaucé",
			body: `@${user.username} vous a offert « ${gift.cardTitle} » via votre guilde.`,
			type: "GUILD_WISH_FULFILLED",
			url: "/guilds",
			tag: `wikicard-guild-gift-${gift.id}`,
		}).catch(() => undefined);
		return gift;
	});

	app.post("/guilds", { config: { rateLimit: RATE_LIMITS.guildWrite } }, async (request, reply) => {
		const user = await requireUser(request);
		const input = z
			.object({
				name: z.string().trim().min(3).max(40),
				tag: z.string().trim().min(2).max(6).regex(/^[A-Za-z0-9]+$/).transform((v) => v.toUpperCase()),
				description: z.string().max(500).optional(),
			})
			.parse(request.body);
		const existing = await prisma.guildMember.findUnique({ where: { userId: user.id } });
		if (existing) throw Object.assign(new Error("Leave your current guild first"), { statusCode: 409 });
		const guild = await prisma.guild.create({
			data: { ownerId: user.id, name: input.name, tag: input.tag, description: input.description ?? null, members: { create: { userId: user.id, role: "OWNER" } } },
			include: { members: true },
		});
		reply.code(201).send(guild);
	});

	app.post("/guilds/:id/invitations", { config: { rateLimit: RATE_LIMITS.guildWrite } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const { username } = z.object({ username: z.string().min(3).max(24) }).parse(request.body);
		const membership = await prisma.guildMember.findFirst({ where: { guildId: id, userId: user.id } });
		if (!membership || !["OWNER", "OFFICER"].includes(membership.role)) throw Object.assign(new Error("Officer permission required"), { statusCode: 403 });
		const invitee = await prisma.user.findFirst({
			where: { username: { equals: username, mode: "insensitive" } },
			select: { id: true },
		});
		if (!invitee) throw Object.assign(new Error("User not found"), { statusCode: 404 });
		if (invitee.id === user.id) throw Object.assign(new Error("You are already in this guild"), { statusCode: 409 });
		if (await prisma.guildMember.findUnique({ where: { userId: invitee.id } })) throw Object.assign(new Error("User is already in a guild"), { statusCode: 409 });
		const existingInvite = await prisma.guildInvitation.findFirst({
			where: { guildId: id, inviteeId: invitee.id, status: "PENDING", expiresAt: { gt: new Date() } },
		});
		if (existingInvite) return existingInvite;
		const invite = await prisma.guildInvitation.create({ data: { guildId: id, inviterId: user.id, inviteeId: invitee.id, expiresAt: new Date(Date.now() + 7 * 86_400_000) } });
		await createNotification({
			userId: invitee.id,
			type: "GUILD_INVITE",
			title: "Invitation de guilde",
			body: "Une guilde souhaite vous recruter.",
			metadata: { invitationId: invite.id, guildId: id },
		});
		return invite;
	});

	app.post("/guild-invitations/:id/respond", { config: { rateLimit: RATE_LIMITS.guildWrite } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const { accept } = z.object({ accept: z.boolean() }).parse(request.body);
		return prisma.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM "GuildInvitation" WHERE id = ${id}::uuid FOR UPDATE`;
			const invite = await tx.guildInvitation.findUniqueOrThrow({ where: { id } });
			if (invite.inviteeId !== user.id) throw Object.assign(new Error("Invitation does not belong to you"), { statusCode: 403 });
			if (invite.status !== "PENDING" || invite.expiresAt <= new Date()) throw Object.assign(new Error("Invitation is no longer valid"), { statusCode: 409 });
			if (!accept) return tx.guildInvitation.update({ where: { id }, data: { status: "DECLINED" } });
			const existing = await tx.guildMember.findUnique({ where: { userId: user.id } });
			if (existing) throw Object.assign(new Error("You are already in a guild"), { statusCode: 409 });
			await tx.guildMember.create({ data: { guildId: invite.guildId, userId: user.id, role: "MEMBER" } });
			await tx.guildInvitation.updateMany({ where: { inviteeId: user.id, status: "PENDING", id: { not: id } }, data: { status: "DECLINED" } });
			return tx.guildInvitation.update({ where: { id }, data: { status: "ACCEPTED" } });
		});
	});

	app.delete("/guilds/:id/members/:memberId", { config: { rateLimit: RATE_LIMITS.guildWrite } }, async (request) => {
		const user = await requireUser(request);
		const { id, memberId } = z.object({ id: z.string().uuid(), memberId: z.string().uuid() }).parse(request.params);

		return prisma.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT "id" FROM "Guild" WHERE "id" = ${id}::uuid FOR UPDATE`;
			const guild = await tx.guild.findFirst({ where: { id, active: true }, select: { ownerId: true } });
			if (!guild) throw Object.assign(new Error("Guild not found"), { statusCode: 404 });
			if (guild.ownerId !== user.id) throw Object.assign(new Error("Guild owner permission required"), { statusCode: 403 });

			const target = await tx.guildMember.findFirst({ where: { id: memberId, guildId: id }, select: { id: true, userId: true, role: true } });
			if (!target) throw Object.assign(new Error("Guild member not found"), { statusCode: 404 });
			if (target.role === "OWNER" || target.userId === user.id) throw Object.assign(new Error("The guild owner cannot be removed"), { statusCode: 409 });

			await tx.guildWishlistItem.deleteMany({ where: { guildId: id, userId: target.userId, fulfilledAt: null } });
			await tx.guildMember.delete({ where: { id: target.id } });
			return { ok: true };
		});
	});

	app.post("/guilds/:id/owner", { config: { rateLimit: RATE_LIMITS.guildWrite } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const { memberId } = z.object({ memberId: z.string().uuid() }).parse(request.body);

		return prisma.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT "id" FROM "Guild" WHERE "id" = ${id}::uuid FOR UPDATE`;
			const guild = await tx.guild.findFirst({ where: { id, active: true }, select: { id: true, ownerId: true } });
			if (!guild) throw Object.assign(new Error("Guild not found"), { statusCode: 404 });
			if (guild.ownerId !== user.id) throw Object.assign(new Error("Guild owner permission required"), { statusCode: 403 });

			const [currentOwner, target] = await Promise.all([
				tx.guildMember.findFirst({ where: { guildId: id, userId: user.id }, select: { id: true, userId: true, role: true } }),
				tx.guildMember.findFirst({ where: { guildId: id, id: memberId }, select: { id: true, userId: true, role: true } }),
			]);
			if (!currentOwner || currentOwner.role !== "OWNER") throw Object.assign(new Error("Guild ownership is inconsistent"), { statusCode: 409 });
			if (!target) throw Object.assign(new Error("Guild member not found"), { statusCode: 404 });
			if (target.userId === user.id || target.role === "OWNER") throw Object.assign(new Error("Choose another guild member"), { statusCode: 409 });

			await tx.guild.update({ where: { id }, data: { ownerId: target.userId } });
			await tx.guildMember.update({ where: { id: currentOwner.id }, data: { role: "OFFICER" } });
			await tx.guildMember.update({ where: { id: target.id }, data: { role: "OWNER" } });
			return { ok: true, ownerId: target.userId };
		});
	});

	app.delete("/guilds/:id", { config: { rateLimit: RATE_LIMITS.guildWrite } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);

		return prisma.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT "id" FROM "Guild" WHERE "id" = ${id}::uuid FOR UPDATE`;
			const guild = await tx.guild.findFirst({ where: { id, active: true }, select: { ownerId: true } });
			if (!guild) throw Object.assign(new Error("Guild not found"), { statusCode: 404 });
			if (guild.ownerId !== user.id) throw Object.assign(new Error("Guild owner permission required"), { statusCode: 403 });

			await tx.guildWishlistItem.deleteMany({ where: { guildId: id, fulfilledAt: null } });
			await tx.guildInvitation.updateMany({ where: { guildId: id, status: "PENDING" }, data: { status: "EXPIRED" } });
			await tx.guildMember.deleteMany({ where: { guildId: id } });
			await tx.guild.update({ where: { id }, data: { active: false } });
			return { ok: true };
		});
	});

	app.post("/guilds/:id/leave", { config: { rateLimit: RATE_LIMITS.guildWrite } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const member = await prisma.guildMember.findFirst({ where: { guildId: id, userId: user.id } });
		if (!member) throw Object.assign(new Error("Not a guild member"), { statusCode: 404 });
		if (member.role === "OWNER") throw Object.assign(new Error("The owner must transfer ownership before leaving"), { statusCode: 409 });
		await prisma.$transaction([
			prisma.guildWishlistItem.deleteMany({ where: { guildId: id, userId: user.id, fulfilledAt: null } }),
			prisma.guildMember.delete({ where: { id: member.id } }),
		]);
		return { ok: true };
	});
}
