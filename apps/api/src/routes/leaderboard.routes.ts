import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { jsonSafe } from "../lib/json.js";
import { RATE_LIMITS } from "../lib/rate-limit.js";
import { requireUser } from "../services/auth.service.js";
import { guildWeekPeriod } from "../services/guild-competition.service.js";

export async function leaderboardRoutes(app: FastifyInstance) {
	app.get("/leaderboard", { config: { rateLimit: RATE_LIMITS.heavyRead } }, async (request) => {
		await requireUser(request);
		const period = guildWeekPeriod();
		const guildSelect = {
			id: true,
			name: true,
			tag: true,
			logoUrl: true,
			level: true,
			xp: true,
			power: true,
			_count: { select: { members: true } },
		} as const;

		const [players, scoredGuilds] = await Promise.all([
			prisma.user.findMany({
				where: {
					status: "ACTIVE",
					OR: [{ role: { not: "ADMIN" } }, { adminLeaderboardVisible: true }],
				},
				orderBy: [{ wins: "desc" }, { xp: "desc" }],
				take: 100,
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
				},
			}),
			prisma.guildWeeklyScore.findMany({
				where: { periodKey: period.key, guild: { active: true } },
				orderBy: [{ totalPoints: "desc" }, { victoryPoints: "desc" }, { questPoints: "desc" }, { communityPoints: "desc" }],
				take: 100,
				select: {
					victoryPoints: true,
					victoryCount: true,
					salePoints: true,
					saleCount: true,
					communityPoints: true,
					communityCount: true,
					questPoints: true,
					totalPoints: true,
					guild: { select: guildSelect },
				},
			}),
		]);

		const publicPlayers = players.map(({ publicAvatarVisible, ...player }) => ({
			...player,
			avatarUrl: publicAvatarVisible ? player.avatarUrl : null,
		}));
		const guilds = scoredGuilds.map(({ guild, ...weeklyScore }) => ({ ...guild, weeklyScore }));
		if (guilds.length < 100) {
			const fallback = await prisma.guild.findMany({
				where: { active: true, id: { notIn: guilds.map((guild) => guild.id) } },
				orderBy: [{ power: "desc" }, { xp: "desc" }],
				take: 100 - guilds.length,
				select: guildSelect,
			});
			guilds.push(
				...fallback.map((guild) => ({
					...guild,
					weeklyScore: {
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
			);
		}

		return jsonSafe({
			players: publicPlayers,
			guilds,
			guildPeriod: { key: period.key, startsAt: period.startsAt, endsAt: period.endsAt, rewardPacksPerMember: 20 },
		});
	});
}
