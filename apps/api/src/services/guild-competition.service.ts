import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";

import { sendPushNotification } from "./push.service.js";
export type GuildActivityType = "BATTLE_WIN" | "SELL_CARD" | "GUILD_CARD_GIFT";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export const GUILD_ACTIVITY_POINTS: Record<GuildActivityType, number> = {
	BATTLE_WIN: 10,
	SELL_CARD: 5,
	GUILD_CARD_GIFT: 10,
};

const GUILD_QUEST_BONUS_RATIO = 0.75;

function guildQuestBonus(type: GuildActivityType, target: number): number {
	return Math.round(GUILD_ACTIVITY_POINTS[type] * target * GUILD_QUEST_BONUS_RATIO);
}

export interface GuildWeekPeriod {
	key: string;
	startsAt: Date;
	endsAt: Date;
}

export interface GuildQuestDefinition {
	key: string;
	title: string;
	description: string;
	eventType: GuildActivityType;
	target: number;
	pointsReward: number;
}

export function guildWeekPeriod(now = new Date()): GuildWeekPeriod {
	const startsAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
	const mondayOffset = (startsAt.getUTCDay() + 6) % 7;
	startsAt.setUTCDate(startsAt.getUTCDate() - mondayOffset);
	const endsAt = new Date(startsAt.getTime() + WEEK_MS);
	return {
		key: startsAt.toISOString().slice(0, 10),
		startsAt,
		endsAt,
	};
}

function weekSeed(period: GuildWeekPeriod): number {
	return Math.floor(period.startsAt.getTime() / WEEK_MS);
}

export function guildWeeklyQuests(now = new Date()): GuildQuestDefinition[] {
	const period = guildWeekPeriod(now);
	const seed = weekSeed(period);
	// Guild quests are collective weekly objectives: harder than before, with a
	// completion bonus proportional to the activity points needed to finish them.
	const victoryTargets = [10, 15, 25];
	const saleTargets = [10, 18, 30];
	const communityTargets = [5, 8, 12];
	const victoryTarget = victoryTargets[Math.abs(seed) % victoryTargets.length]!;
	const saleTarget = saleTargets[Math.abs(seed + 1) % saleTargets.length]!;
	const communityTarget = communityTargets[Math.abs(seed + 2) % communityTargets.length]!;

	return [
		{
			key: `${period.key}:duels`,
			title: "Escouade victorieuse",
			description: `Remportez ${victoryTarget} combats contre des joueurs extérieurs à la guilde.`,
			eventType: "BATTLE_WIN",
			target: victoryTarget,
			pointsReward: guildQuestBonus("BATTLE_WIN", victoryTarget),
		},
		{
			key: `${period.key}:market`,
			title: "Comptoir actif",
			description: `Vendez ${saleTarget} cartes aux enchères pendant la semaine.`,
			eventType: "SELL_CARD",
			target: saleTarget,
			pointsReward: guildQuestBonus("SELL_CARD", saleTarget),
		},
		{
			key: `${period.key}:community`,
			title: "Chaîne d'entraide",
			description: `Offrez ${communityTarget} cartes via les souhaits des membres.`,
			eventType: "GUILD_CARD_GIFT",
			target: communityTarget,
			pointsReward: guildQuestBonus("GUILD_CARD_GIFT", communityTarget),
		},
	];
}

function scoreIncrement(type: GuildActivityType, points: number) {
	if (type === "BATTLE_WIN") return { victoryPoints: { increment: points }, victoryCount: { increment: 1 }, totalPoints: { increment: points } };
	if (type === "SELL_CARD") return { salePoints: { increment: points }, saleCount: { increment: 1 }, totalPoints: { increment: points } };
	return { communityPoints: { increment: points }, communityCount: { increment: 1 }, totalPoints: { increment: points } };
}

export async function recordGuildActivityTx(tx: Prisma.TransactionClient, input: { userId: string; type: GuildActivityType; idempotencyKey: string; now?: Date }) {
	const membership = await tx.guildMember.findUnique({ where: { userId: input.userId }, select: { guildId: true } });
	if (!membership) return null;

	const now = input.now ?? new Date();
	const period = guildWeekPeriod(now);
	const points = GUILD_ACTIVITY_POINTS[input.type];
	const inserted = await tx.$queryRaw<Array<{ id: string }>>`
		INSERT INTO "GuildPointEvent" ("id", "guildId", "userId", "periodKey", "type", "points", "idempotencyKey", "createdAt")
		VALUES (gen_random_uuid(), ${membership.guildId}::uuid, ${input.userId}::uuid, ${period.key}, ${input.type}, ${points}, ${input.idempotencyKey}, ${now})
		ON CONFLICT ("idempotencyKey") DO NOTHING
		RETURNING "id"
	`;
	if (!inserted.length) return { duplicate: true, guildId: membership.guildId, periodKey: period.key };

	await tx.guildWeeklyScore.upsert({
		where: { guildId_periodKey: { guildId: membership.guildId, periodKey: period.key } },
		create: {
			guildId: membership.guildId,
			periodKey: period.key,
			...(input.type === "BATTLE_WIN" ? { victoryPoints: points, victoryCount: 1 } : {}),
			...(input.type === "SELL_CARD" ? { salePoints: points, saleCount: 1 } : {}),
			...(input.type === "GUILD_CARD_GIFT" ? { communityPoints: points, communityCount: 1 } : {}),
			totalPoints: points,
		},
		update: scoreIncrement(input.type, points),
	});

	const matchingQuests = guildWeeklyQuests(now).filter((quest) => quest.eventType === input.type);
	for (const quest of matchingQuests) {
		const progress = await tx.guildWeeklyQuestProgress.upsert({
			where: {
				guildId_periodKey_questKey: {
					guildId: membership.guildId,
					periodKey: period.key,
					questKey: quest.key,
				},
			},
			create: {
				guildId: membership.guildId,
				periodKey: period.key,
				questKey: quest.key,
				eventType: quest.eventType,
				target: quest.target,
				progress: 1,
				pointsReward: quest.pointsReward,
			},
			update: { progress: { increment: 1 } },
		});

		if (progress.progress > quest.target) {
			await tx.guildWeeklyQuestProgress.update({ where: { id: progress.id }, data: { progress: quest.target } });
		}
		if (!progress.completedAt && progress.progress >= quest.target) {
			const completed = await tx.guildWeeklyQuestProgress.updateMany({
				where: { id: progress.id, completedAt: null },
				data: { completedAt: now, progress: quest.target },
			});
			if (completed.count === 1) {
				await tx.guildWeeklyScore.update({
					where: { guildId_periodKey: { guildId: membership.guildId, periodKey: period.key } },
					data: { questPoints: { increment: quest.pointsReward }, totalPoints: { increment: quest.pointsReward } },
				});
			}
		}
	}

	return { duplicate: false, guildId: membership.guildId, periodKey: period.key, points };
}

export async function recordGuildActivity(input: { userId: string; type: GuildActivityType; idempotencyKey: string; now?: Date }) {
	return prisma.$transaction((tx) => recordGuildActivityTx(tx, input));
}

export async function recordGuildBattleWin(input: { winnerUserId: string; loserUserId: string; battleId: string; now?: Date }) {
	return prisma.$transaction(async (tx) => {
		const memberships = await tx.guildMember.findMany({
			where: { userId: { in: [input.winnerUserId, input.loserUserId] } },
			select: { userId: true, guildId: true },
		});
		const winnerMembership = memberships.find((membership) => membership.userId === input.winnerUserId);
		if (!winnerMembership) return { counted: false as const, reason: "winner-has-no-guild" as const };

		const loserMembership = memberships.find((membership) => membership.userId === input.loserUserId);
		if (loserMembership?.guildId === winnerMembership.guildId) {
			return { counted: false as const, reason: "same-guild-battle" as const, guildId: winnerMembership.guildId };
		}

		const activity = await recordGuildActivityTx(tx, {
			userId: input.winnerUserId,
			type: "BATTLE_WIN",
			idempotencyKey: `guild-battle-win:${input.battleId}`,
			...(input.now ? { now: input.now } : {}),
		});
		if (!activity) return { counted: false as const, reason: "winner-has-no-guild" as const };
		return {
			counted: !activity.duplicate,
			reason: activity.duplicate ? ("duplicate" as const) : ("counted" as const),
			guildId: winnerMembership.guildId,
		};
	});
}

export async function finalizePreviousGuildWeek(now = new Date()) {
	const current = guildWeekPeriod(now);
	const previous = guildWeekPeriod(new Date(current.startsAt.getTime() - 1));
	const winner = await prisma.guildWeeklyScore.findFirst({
		where: { periodKey: previous.key, totalPoints: { gt: 0 } },
		orderBy: [{ totalPoints: "desc" }, { victoryPoints: "desc" }, { questPoints: "desc" }, { communityPoints: "desc" }, { salePoints: "desc" }, { guildId: "asc" }],
		select: { id: true, guildId: true, rewardGrantedAt: true, totalPoints: true },
	});
	if (!winner) return { periodKey: previous.key, rewarded: false, reason: "no-active-guild" };
	if (winner.rewardGrantedAt) return { periodKey: previous.key, rewarded: false, reason: "already-rewarded", guildId: winner.guildId };

	let rewardedUserIds: string[] = [];
	const result = await prisma.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT "id" FROM "GuildWeeklyScore" WHERE "id" = ${winner.id}::uuid FOR UPDATE`;
		const locked = await tx.guildWeeklyScore.findUniqueOrThrow({ where: { id: winner.id }, select: { rewardGrantedAt: true } });
		if (locked.rewardGrantedAt) return { periodKey: previous.key, rewarded: false, reason: "already-rewarded", guildId: winner.guildId };

		const members = await tx.guildMember.findMany({ where: { guildId: winner.guildId }, select: { userId: true } });
		const ids = members.map((member) => member.userId);
		rewardedUserIds = ids;
		if (ids.length) {
			await tx.user.updateMany({ where: { id: { in: ids } }, data: { bonusPackCount: { increment: 20 } } });
			await tx.notification.createMany({
				data: ids.map((userId) => ({
					userId,
					type: "GUILD_WEEK_WINNER",
					title: "Votre guilde remporte la semaine",
					body: "20 packs bonus ont été ajoutés à votre compte. Cette récompense n'est attribuée qu'une fois pour cette semaine.",
					metadata: { guildId: winner.guildId, periodKey: previous.key, packs: 20 },
				})),
			});
		}
		await tx.guildWeeklyScore.update({ where: { id: winner.id }, data: { rewardGrantedAt: now } });
		return { periodKey: previous.key, rewarded: true, guildId: winner.guildId, members: ids.length, packsEach: 20 };
	});
	for (const userId of rewardedUserIds) {
		void sendPushNotification(userId, {
			title: "Votre guilde remporte la semaine",
			body: "20 packs bonus ont été ajoutés à votre compte.",
			type: "GUILD_WEEK_WINNER",
			url: "/guilds",
			tag: `wikicard-guild-week-${previous.key}`,
		}).catch(() => undefined);
	}
	return result;
}
