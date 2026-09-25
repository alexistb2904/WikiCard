import { levelFromXp } from "@wikicard/shared";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { getRuntimeGameConfig } from "./config.service.js";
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
	if (current.status === "ACTIVE" && progress >= quest.target) {
		await tx.questProgress.update({ where: { id: current.id }, data: { progress: quest.target, status: "COMPLETED" } });
		await tx.notification.create({ data: { userId, type: "QUEST_COMPLETE", title: "Quête terminée", body: quest.title, metadata: { questId: quest.id } } });
		return quest.id;
	}
	return null;
}

export async function synchronizeCollectionQuests(userId: string): Promise<string[]> {
	return prisma.$transaction(async (tx) => {
		const quests = await tx.quest.findMany({ where: { active: true, eventType: "COMPLETE_BASIC_STARTER_SET" } });
		const questDefinitions = quests.map((quest) => ({ quest, definitionIds: starterDefinitionIds(quest.metadata) }));
		const allDefinitionIds = [...new Set(questDefinitions.flatMap((entry) => entry.definitionIds))];
		const owned = allDefinitionIds.length
			? await tx.cardInstance.findMany({
					where: { ownerId: userId, cardDefinitionId: { in: allDefinitionIds } },
					distinct: ["cardDefinitionId"],
					select: { cardDefinitionId: true },
				})
			: [];
		const ownedIds = new Set(owned.map((entry) => entry.cardDefinitionId));
		const completed: string[] = [];
		for (const { quest, definitionIds } of questDefinitions) {
			if (!definitionIds.length) continue;
			const progress = definitionIds.reduce((count, definitionId) => count + (ownedIds.has(definitionId) ? 1 : 0), 0);
			const completedQuestId = await setCollectionProgress(tx, userId, quest, progress);
			if (completedQuestId) completed.push(completedQuestId);
		}
		return completed;
	});
}

export type GameEventInput = {
	userId: string;
	eventType: string;
	amount?: number;
	idempotencyKey: string;
	metadata?: Prisma.InputJsonValue;
};

export async function recordGameEvents(inputs: GameEventInput[]) {
	if (!inputs.length) return [];
	await ensureQuestCatalog();
	return prisma.$transaction(async (tx) => {
		const eventTypes = [...new Set(inputs.map((input) => input.eventType))];
		const quests = await tx.quest.findMany({ where: { active: true, eventType: { in: eventTypes } } });
		const questsByType = new Map<string, typeof quests>();
		for (const quest of quests) {
			const list = questsByType.get(quest.eventType) ?? [];
			list.push(quest);
			questsByType.set(quest.eventType, list);
		}

		const increments = new Map<
			string,
			{ quest: (typeof quests)[number]; userId: string; periodKey: string; amount: number }
		>();
		const existingKeys = new Set(
			(
				await tx.gameEvent.findMany({
					where: { idempotencyKey: { in: inputs.map((input) => input.idempotencyKey) } },
					select: { idempotencyKey: true },
				})
			).map((event) => event.idempotencyKey),
		);
		for (const input of inputs) {
			if (existingKeys.has(input.idempotencyKey)) continue;
			const amount = input.amount ?? 1;
			await tx.gameEvent.create({
				data: {
					userId: input.userId,
					eventType: input.eventType,
					amount,
					idempotencyKey: input.idempotencyKey,
					...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
				},
			});
			for (const quest of questsByType.get(input.eventType) ?? []) {
				if (!questMatches(quest.metadata, input.metadata)) continue;
				const key = periodKey(quest.cadence);
				const aggregateKey = `${input.userId}:${quest.id}:${key}`;
				const current = increments.get(aggregateKey);
				if (current) current.amount += amount;
				else increments.set(aggregateKey, { quest, userId: input.userId, periodKey: key, amount });
			}
		}

		const completed: string[] = [];
		const notifications: Array<{ userId: string; type: string; title: string; body: string; metadata: Prisma.InputJsonValue }> = [];
		for (const { quest, userId, periodKey: key, amount } of increments.values()) {
			const current = await tx.questProgress.upsert({
				where: { userId_questId_periodKey: { userId, questId: quest.id, periodKey: key } },
				create: { userId, questId: quest.id, periodKey: key, progress: Math.min(quest.target, amount) },
				update: { progress: { increment: amount } },
			});
			const progress = Math.min(quest.target, current.progress);
			if (progress >= quest.target && current.status === "ACTIVE") {
				await tx.questProgress.update({ where: { id: current.id }, data: { progress: quest.target, status: "COMPLETED" } });
				notifications.push({
					userId,
					type: "QUEST_COMPLETE",
					title: "Quête terminée",
					body: quest.title,
					metadata: { questId: quest.id },
				});
				completed.push(quest.id);
			} else if (current.progress > quest.target) {
				await tx.questProgress.update({ where: { id: current.id }, data: { progress: quest.target } });
			}
		}
		if (notifications.length) await tx.notification.createMany({ data: notifications });
		return completed;
	});
}

export async function recordGameEvent(input: GameEventInput) {
	return recordGameEvents([input]);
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
		await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
		const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { packCount: true, xp: true, role: true } });
		const nextXp = user.xp + quest.xpReward;
		const packRule = config.packRulesByRole[user.role];
		await tx.user.update({
			where: { id: userId },
			data: {
				xp: nextXp,
				level: levelFromXp(nextXp),
				packCount: Math.min(packRule.maxPacks, user.packCount + quest.packReward),
			},
		});
		return tx.questProgress.update({ where: { id: progress.id }, data: { status: "CLAIMED", claimedAt: new Date() } });
	});
}
