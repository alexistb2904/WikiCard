import { levelFromXp } from "@wikicard/shared";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { getRuntimeGameConfig } from "./config.service.js";
import { sendNotificationPush } from "./push.service.js";
import { ensureQuestCatalog, questPeriod } from "./quest-catalog.service.js";

function periodKey(cadence: "DAILY" | "WEEKLY" | "ACHIEVEMENT", now = new Date()): string {
	return cadence === "ACHIEVEMENT" ? "lifetime" : questPeriod(cadence, now);
}

function questMatches(metadata: Prisma.JsonValue | null, eventMetadata: Prisma.InputJsonValue | undefined): boolean {
	if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return true;
	if (!eventMetadata || typeof eventMetadata !== "object" || Array.isArray(eventMetadata)) return Object.keys(metadata).length === 0;
	const condition = metadata as Record<string, unknown>;
	const event = eventMetadata as Record<string, unknown>;
	if (typeof condition.rarity === "string" && event.rarity !== condition.rarity) return false;
	return true;
}

function starterDefinitionIds(metadata: Prisma.JsonValue | null): string[] {
	if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return [];
	const value = (metadata as Record<string, unknown>).definitionIds;
	return Array.isArray(value) && value.every((id) => typeof id === "string") ? [...new Set(value)] : [];
}

function collectionQuestMetadata(metadata: Prisma.JsonValue | null): { scope: "ALL" | "RARITY"; rarity?: string } | null {
	if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
	const value = metadata as Record<string, unknown>;
	if (value.collectionScope === "ALL") return { scope: "ALL" };
	if (value.collectionScope === "RARITY" && typeof value.rarity === "string") return { scope: "RARITY", rarity: value.rarity };
	return null;
}

async function setCollectionProgress(
	tx: Prisma.TransactionClient,
	userId: string,
	quest: { id: string; cadence: "DAILY" | "WEEKLY" | "ACHIEVEMENT"; target: number; title: string },
	progress: number
) {
	const key = periodKey(quest.cadence);
	const current = await tx.questProgress.upsert({
		where: { userId_questId_periodKey: { userId, questId: quest.id, periodKey: key } },
		create: { userId, questId: quest.id, periodKey: key, progress: Math.min(quest.target, progress) },
		update: { progress: Math.min(quest.target, progress) },
	});
	if (current.status !== "ACTIVE") {
		if (current.progress !== quest.target) {
			await tx.questProgress.update({ where: { id: current.id }, data: { progress: quest.target } });
		}
		return null;
	}
	if (progress >= quest.target) {
		await tx.questProgress.update({ where: { id: current.id }, data: { progress: quest.target, status: "COMPLETED" } });
		await tx.notification.create({ data: { userId, type: "QUEST_COMPLETE", title: "Quête terminée", body: quest.title, metadata: { questId: quest.id } } });
		return quest.id;
	}
	return null;
}

export async function synchronizeCollectionQuests(userId: string): Promise<string[]> {
	const completed = await prisma.$transaction(async (tx) => {
		const quests = await tx.quest.findMany({
			where: { active: true, eventType: { in: ["COMPLETE_BASIC_STARTER_SET", "COLLECT_RARITY_SET", "COLLECT_ALL_CARDS"] } },
		});
		const completed: string[] = [];
		const ownedByRarityRows = await tx.$queryRaw<Array<{ rarity: string; count: bigint }>>`
			SELECT cd."rarity"::text AS rarity, COUNT(DISTINCT ci."cardDefinitionId")::bigint AS count
			FROM "CardInstance" ci
			JOIN "CardDefinition" cd ON cd.id = ci."cardDefinitionId"
			JOIN "WikipediaArticle" wa ON wa.id = cd."wikipediaArticleId"
			WHERE ci."ownerId" = ${userId}::uuid
				AND ci."recycledAt" IS NULL
				AND cd.active = true
				AND wa.description IS NOT NULL
				AND wa.extract IS NOT NULL
				AND wa.description <> ''
				AND wa.extract <> ''
				AND wa."articleLength" >= 500
			GROUP BY cd."rarity"
		`;
		const ownedByRarity = new Map(ownedByRarityRows.map((entry) => [entry.rarity, Number(entry.count)]));
		const ownedTotal = [...ownedByRarity.values()].reduce((sum, count) => sum + count, 0);
		const availableByRarityRows = await tx.$queryRaw<Array<{ rarity: string; count: bigint }>>`
			SELECT cd."rarity"::text AS rarity, COUNT(*)::bigint AS count
			FROM "CardDefinition" cd
			JOIN "WikipediaArticle" wa ON wa.id = cd."wikipediaArticleId"
			WHERE cd.active = true
				AND wa.description IS NOT NULL
				AND wa.extract IS NOT NULL
				AND wa.description <> ''
				AND wa.extract <> ''
				AND wa."articleLength" >= 500
			GROUP BY cd."rarity"
		`;
		const availableByRarity = new Map(availableByRarityRows.map((entry) => [entry.rarity, Number(entry.count)]));
		const availableTotal = [...availableByRarity.values()].reduce((sum, count) => sum + count, 0);
		for (const quest of quests) {
			let progress = 0;
			if (quest.eventType === "COMPLETE_BASIC_STARTER_SET") {
				const definitionIds = starterDefinitionIds(quest.metadata);
				if (!definitionIds.length) continue;
				const owned = await tx.cardInstance.findMany({
					where: { ownerId: userId, recycledAt: null, cardDefinitionId: { in: definitionIds } },
					distinct: ["cardDefinitionId"],
					select: { cardDefinitionId: true },
				});
				progress = owned.length;
			} else {
				const metadata = collectionQuestMetadata(quest.metadata);
				if (!metadata) continue;
				progress = metadata.scope === "ALL" ? ownedTotal : ownedByRarity.get(metadata.rarity ?? "") ?? 0;
				const target = Math.max(1, metadata.scope === "ALL" ? availableTotal : availableByRarity.get(metadata.rarity ?? "") ?? 0);
				if (quest.target !== target) await tx.quest.update({ where: { id: quest.id }, data: { target } });
				const completedQuestId = await setCollectionProgress(tx, userId, { ...quest, target }, progress);
				if (completedQuestId) completed.push(completedQuestId);
				continue;
			}
			const completedQuestId = await setCollectionProgress(tx, userId, quest, progress);
			if (completedQuestId) completed.push(completedQuestId);
		}
		return completed;
	});
	if (completed.length) {
		const quests = await prisma.quest.findMany({ where: { id: { in: completed } }, select: { id: true, title: true } });
		for (const quest of quests) {
			void sendNotificationPush({
				userId,
				type: "QUEST_COMPLETE",
				title: "Quête terminée",
				body: quest.title,
				metadata: { questId: quest.id },
			}).catch(() => undefined);
		}
	}
	return completed;
}

export async function recordGameEvent(input: { userId: string; eventType: string; amount?: number; idempotencyKey: string; metadata?: Prisma.InputJsonValue }) {
	await ensureQuestCatalog();
	const completed = await prisma.$transaction(async (tx) => {
		const exists = await tx.gameEvent.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
		if (exists) return [];
		await tx.gameEvent.create({
			data: {
				userId: input.userId,
				eventType: input.eventType,
				amount: input.amount ?? 1,
				idempotencyKey: input.idempotencyKey,
				...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
			},
		});
		const quests = await tx.quest.findMany({ where: { active: true, eventType: input.eventType } });
		const completed: string[] = [];
		for (const quest of quests) {
			if (!questMatches(quest.metadata, input.metadata)) continue;
			const key = periodKey(quest.cadence);
			const current = await tx.questProgress.upsert({
				where: { userId_questId_periodKey: { userId: input.userId, questId: quest.id, periodKey: key } },
				create: { userId: input.userId, questId: quest.id, periodKey: key, progress: Math.min(quest.target, input.amount ?? 1) },
				update: { progress: { increment: input.amount ?? 1 } },
			});
			const progress = Math.min(quest.target, current.progress);
			if (progress >= quest.target && current.status === "ACTIVE") {
				await tx.questProgress.update({ where: { id: current.id }, data: { progress: quest.target, status: "COMPLETED" } });
				await tx.notification.create({
					data: { userId: input.userId, type: "QUEST_COMPLETE", title: "Quête terminée", body: quest.title, metadata: { questId: quest.id } },
				});
				completed.push(quest.id);
			} else if (current.progress > quest.target) {
				await tx.questProgress.update({ where: { id: current.id }, data: { progress: quest.target } });
			}
		}
		return completed;
	});
	if (completed.length) {
		const quests = await prisma.quest.findMany({ where: { id: { in: completed } }, select: { id: true, title: true } });
		for (const quest of quests) {
			void sendNotificationPush({
				userId: input.userId,
				type: "QUEST_COMPLETE",
				title: "Quête terminée",
				body: quest.title,
				metadata: { questId: quest.id },
			}).catch(() => undefined);
		}
	}
	return completed;
}

export async function claimQuest(userId: string, progressId: string) {
	const config = await getRuntimeGameConfig();
	return prisma.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT id FROM "QuestProgress" WHERE id = ${progressId}::uuid FOR UPDATE`;
		const progress = await tx.questProgress.findUniqueOrThrow({ where: { id: progressId }, include: { quest: true } });
		if (progress.userId !== userId) throw Object.assign(new Error("Quest does not belong to you"), { statusCode: 403 });
		if (progress.status !== "COMPLETED") throw Object.assign(new Error("Quest is not claimable"), { statusCode: 409 });
		const quest = progress.quest;

		if (quest.creditReward > 0n) {
			await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
			await tx.wallet.upsert({ where: { userId }, create: { userId }, update: {} });
			await tx.$queryRaw`SELECT id FROM "Wallet" WHERE "userId" = ${userId}::uuid FOR UPDATE`;
			const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
			const after = wallet.balance + quest.creditReward;
			await tx.wallet.update({ where: { id: wallet.id }, data: { balance: after, version: { increment: 1 } } });
			await tx.walletTransaction.create({
				data: {
					walletId: wallet.id,
					amount: quest.creditReward,
					balanceBefore: wallet.balance,
					balanceAfter: after,
					type: "QUEST_REWARD",
					originType: "QuestProgress",
					originId: progress.id,
					idempotencyKey: `quest-claim:${progress.id}`,
				},
			});
		}
		const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { packCount: true, bonusPackCount: true, xp: true, role: true } });
		const nextXp = user.xp + quest.xpReward;
		const packRule = config.packRulesByRole[user.role];
		const permanentReward = quest.cadence === "ACHIEVEMENT";
		await tx.user.update({
			where: { id: userId },
			data: {
				xp: nextXp,
				level: levelFromXp(nextXp),
				...(permanentReward
					? { bonusPackCount: { increment: quest.packReward } }
					: { packCount: Math.min(packRule.maxPacks, user.packCount + quest.packReward) }),
			},
		});
		return tx.questProgress.update({ where: { id: progress.id }, data: { status: "CLAIMED", claimedAt: new Date() } });
	});
}
