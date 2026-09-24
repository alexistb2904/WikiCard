import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { jsonSafe } from "../lib/json.js";
import { requireUser } from "../services/auth.service.js";

export async function guildRoutes(app: FastifyInstance) {
	app.get("/guilds/me", async (request) => {
		const user = await requireUser(request);
		return prisma.guildMember.findUnique({ where: { userId: user.id }, include: { guild: { select: { id: true, name: true, tag: true, active: true } } } });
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

	app.post("/guilds", async (request, reply) => {
		const user = await requireUser(request);
		const input = z
			.object({
				name: z.string().trim().min(3).max(40),
				tag: z
					.string()
					.trim()
					.min(2)
					.max(6)
					.regex(/^[A-Za-z0-9]+$/)
					.transform((v) => v.toUpperCase()),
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
		if (await prisma.guildMember.findUnique({ where: { userId: invitee.id } })) throw Object.assign(new Error("User is already in a guild"), { statusCode: 409 });
		const invite = await prisma.guildInvitation.create({ data: { guildId: id, inviterId: user.id, inviteeId: invitee.id, expiresAt: new Date(Date.now() + 7 * 86_400_000) } });
		await prisma.notification.create({
			data: {
				userId: invitee.id,
				type: "GUILD_INVITE",
				title: "Invitation de guilde",
				body: "Une guilde souhaite vous recruter.",
				metadata: { invitationId: invite.id, guildId: id },
			},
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
			return tx.guildInvitation.update({ where: { id }, data: { status: "ACCEPTED" } });
		});
	});

	app.post("/guilds/:id/leave", async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const member = await prisma.guildMember.findFirst({ where: { guildId: id, userId: user.id } });
		if (!member) throw Object.assign(new Error("Not a guild member"), { statusCode: 404 });
		if (member.role === "OWNER") throw Object.assign(new Error("The owner must transfer ownership or dissolve the guild through administration"), { statusCode: 409 });
		await prisma.guildMember.delete({ where: { id: member.id } });
		return { ok: true };
	});
}
