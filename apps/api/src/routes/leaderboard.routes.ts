import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { jsonSafe } from "../lib/json.js";
import { requireUser } from "../services/auth.service.js";

export async function leaderboardRoutes(app: FastifyInstance) {
	app.get("/leaderboard", async (request) => {
		await requireUser(request);
		const [players, guilds] = await Promise.all([
			prisma.user.findMany({
				where: { status: "ACTIVE" },
				orderBy: [{ wins: "desc" }, { xp: "desc" }],
				take: 100,
				select: { username: true, avatarUrl: true, role: true, level: true, xp: true, wins: true, losses: true },
			}),
			prisma.guild.findMany({
				where: { active: true },
				orderBy: [{ power: "desc" }, { xp: "desc" }],
				take: 100,
				select: { name: true, tag: true, logoUrl: true, level: true, xp: true, power: true, _count: { select: { members: true } } },
			}),
		]);
		return jsonSafe({ players, guilds });
	});
}
