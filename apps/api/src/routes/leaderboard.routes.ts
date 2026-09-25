import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { jsonSafe } from "../lib/json.js";
import { requireUser } from "../services/auth.service.js";
import { guildWeekPeriod } from "../services/guild-competition.service.js";

export async function leaderboardRoutes(app: FastifyInstance) {
	app.get("/leaderboard", async (request) => {
		await requireUser(request);
		const period = guildWeekPeriod();
		const [players, guildRows] = await Promise.all([
			prisma.user.findMany({
				where: { status: "ACTIVE" },
				orderBy: [{ wins: "desc" }, { xp: "desc" }],
				take: 100,
				select: { id: true, username: true, avatarUrl: true, role: true, level: true, xp: true, wins: true, losses: true },
			}),
			prisma.guild.findMany({
				where: { active: true },
				orderBy: [{ power: "desc" }, { xp: "desc" }],
				take: 250,
				select: {
					id: true,
					name: true,
					tag: true,
					logoUrl: true,
					level: true,
					xp: true,
					power: true,
					_count: { select: { members: true } },
					weeklyScores: {
						where: { periodKey: period.key },
						take: 1,
						select: {
							victoryPoints: true,
							victoryCount: true,
							salePoints: true,
							saleCount: true,
							communityPoints: true,
							communityCount: true,
							questPoints: true,
							totalPoints: true,
						},
					},
				},
			}),
		]);
		const guilds = guildRows
			.map(({ weeklyScores, ...guild }) => ({
				...guild,
				weeklyScore: weeklyScores[0] ?? {
					victoryPoints: 0,
					victoryCount: 0,
					salePoints: 0,
					saleCount: 0,
					communityPoints: 0,
					communityCount: 0,
					questPoints: 0,
					totalPoints: 0,
				},
			}))
			.sort((a, b) => b.weeklyScore.totalPoints - a.weeklyScore.totalPoints || b.power - a.power || b.xp - a.xp)
			.slice(0, 100);
		return jsonSafe({
			players,
			guilds,
			guildPeriod: { key: period.key, startsAt: period.startsAt, endsAt: period.endsAt, rewardPacksPerMember: 20 },
		});
	});
}
