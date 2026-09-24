import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { getRuntimeGameConfig } from "./config.service.js";

function periodKey(cadence: "DAILY" | "WEEKLY" | "ACHIEVEMENT", now = new Date()): string {
  const year = now.getUTCFullYear();
  const dayStart = Date.UTC(year, 0, 1);
  const day = Math.floor((Date.UTC(year, now.getUTCMonth(), now.getUTCDate()) - dayStart) / 86_400_000) + 1;
  if (cadence === "DAILY") return `${year}-D${String(day).padStart(3, "0")}`;
  if (cadence === "WEEKLY") return `${year}-W${String(Math.ceil(day / 7)).padStart(2, "0")}`;
  return "lifetime";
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

async function setCollectionProgress(tx: Prisma.TransactionClient, userId: string, quest: { id: string; cadence: "DAILY" | "WEEKLY" | "ACHIEVEMENT"; target: number; title: string }, progress: number) {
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
    const completed: string[] = [];
    for (const quest of quests) {
      const definitionIds = starterDefinitionIds(quest.metadata);
      if (!definitionIds.length) continue;
      const owned = await tx.cardInstance.findMany({ where: { ownerId: userId, cardDefinitionId: { in: definitionIds } }, distinct: ["cardDefinitionId"], select: { cardDefinitionId: true } });
      const completedQuestId = await setCollectionProgress(tx, userId, quest, owned.length);
      if (completedQuestId) completed.push(completedQuestId);
    }
    return completed;
  });
}

export async function recordGameEvent(input: { userId: string; eventType: string; amount?: number; idempotencyKey: string; metadata?: Prisma.InputJsonValue }) {
  return prisma.$transaction(async (tx) => {
    const exists = await tx.gameEvent.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (exists) return [];
    await tx.gameEvent.create({ data: { userId: input.userId, eventType: input.eventType, amount: input.amount ?? 1, idempotencyKey: input.idempotencyKey, ...(input.metadata !== undefined ? { metadata: input.metadata } : {}) } });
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
        await tx.notification.create({ data: { userId: input.userId, type: "QUEST_COMPLETE", title: "Quête terminée", body: quest.title, metadata: { questId: quest.id } } });
        completed.push(quest.id);
      } else if (current.progress > quest.target) {
        await tx.questProgress.update({ where: { id: current.id }, data: { progress: quest.target } });
      }
    }
    return completed;
  });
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
          walletId: wallet.id, amount: quest.creditReward, balanceBefore: wallet.balance, balanceAfter: after,
          type: "QUEST_REWARD", originType: "QuestProgress", originId: progress.id,
          idempotencyKey: `quest-claim:${progress.id}`,
        },
      });
    }
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { packCount: true } });
    await tx.user.update({
      where: { id: userId },
      data: {
        xp: { increment: quest.xpReward },
        packCount: Math.min(config.packMax, user.packCount + quest.packReward),
      },
    });
    return tx.questProgress.update({ where: { id: progress.id }, data: { status: "CLAIMED", claimedAt: new Date() } });
  });
}
