import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { jsonSafe } from "../lib/json.js";
import { requireUser } from "../services/auth.service.js";
import { createNotification } from "../services/notification.service.js";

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

	app.get("/guilds", async (request) => {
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

	app.get("/guilds/:id", async (request) => {
		await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		return jsonSafe(
			await prisma.guild.findFirstOrThrow({
				where: { id, active: true },
				include: {
					owner: { select: { username: true } },
					members: {
						orderBy: [{ role: "asc" }, { joinedAt: "asc" }],
						select: {
							id: true,
							role: true,
							joinedAt: true,
							user: { select: { username: true, avatarUrl: true, level: true, xp: true, wins: true, losses: true, _count: { select: { cards: true, decks: true } } } },
						},
					},
				},
			})
		);
	});

	app.get("/guilds/:id/members/:username", async (request) => {
		const viewer = await requireUser(request);
		const { id, username } = z.object({ id: z.string().uuid(), username: z.string().min(3).max(24) }).parse(request.params);
		const query = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(48).default(24) }).parse(request.query);
		const viewerMembership = await prisma.guildMember.findUnique({ where: { userId: viewer.id } });
		if (!viewerMembership || viewerMembership.guildId !== id) throw Object.assign(new Error("Guild member access required"), { statusCode: 403 });
		const target = await prisma.guildMember.findFirst({
			where: { guildId: id, user: { username } },
			select: {
				role: true,
				joinedAt: true,
				user: { select: { id: true, username: true, avatarUrl: true, role: true, level: true, xp: true, wins: true, losses: true, createdAt: true } },
			},
		});
		if (!target) throw Object.assign(new Error("Guild member not found"), { statusCode: 404 });
		const [copies, distinct, decks, cards, cardTotal] = await Promise.all([
			prisma.cardInstance.count({ where: { ownerId: target.user.id } }),
			prisma.cardInstance.groupBy({ by: ["cardDefinitionId"], where: { ownerId: target.user.id }, _count: true }),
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
				where: { ownerId: target.user.id },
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
			prisma.cardInstance.count({ where: { ownerId: target.user.id } }),
		]);
		return jsonSafe({
			...target,
			user: { ...target.user, collection: { copies, discovered: distinct.length }, winRatio: target.user.wins + target.user.losses === 0 ? 0 : target.user.wins / (target.user.wins + target.user.losses) },
			decks,
			cards: { items: cards, total: cardTotal, page: query.page, pages: Math.ceil(cardTotal / query.limit) },
		});
	});

	app.post("/guilds", async (request, reply) => {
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

	app.post("/guilds/:id/invitations", async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const { username } = z.object({ username: z.string().min(3).max(24) }).parse(request.body);
		const membership = await prisma.guildMember.findFirst({ where: { guildId: id, userId: user.id } });
		if (!membership || !["OWNER", "OFFICER"].includes(membership.role)) throw Object.assign(new Error("Officer permission required"), { statusCode: 403 });
		const invitee = await prisma.user.findUnique({ where: { username }, select: { id: true } });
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

	app.post("/guild-invitations/:id/respond", async (request) => {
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

	app.post("/guilds/:id/leave", async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const member = await prisma.guildMember.findFirst({ where: { guildId: id, userId: user.id } });
		if (!member) throw Object.assign(new Error("Not a guild member"), { statusCode: 404 });
		if (member.role === "OWNER") throw Object.assign(new Error("The owner must transfer ownership before leaving"), { statusCode: 409 });
		await prisma.guildMember.delete({ where: { id: member.id } });
		return { ok: true };
	});
}
