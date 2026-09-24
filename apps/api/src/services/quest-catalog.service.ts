import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";

export type QuestSeed = {
  key: string;
  title: string;
  description: string;
  cadence: "DAILY" | "WEEKLY" | "ACHIEVEMENT";
  eventType: string;
  target: number;
  creditReward: bigint;
  xpReward: number;
  packReward: number;
  metadata?: Prisma.InputJsonValue;
};

function quest(seed: Omit<QuestSeed, "packReward"> & { packReward?: number }): QuestSeed {
  return { ...seed, packReward: seed.packReward ?? 0 };
}

export function buildQuestCatalog(input: { starterBasicDefinitionIds: string[] }): QuestSeed[] {
  const definitionIds = [...new Set(input.starterBasicDefinitionIds)].sort();
  const quests: QuestSeed[] = [
    quest({ key: "daily-basic-2", title: "Pages essentielles", description: "Obtenir 2 cartes Basiques aujourd’hui", cadence: "DAILY", eventType: "OBTAIN_CARD", target: 2, creditReward: 100n, xpReward: 40, metadata: { rarity: "BASIC" } }),
    quest({ key: "daily-open-2", title: "Rituel d’ouverture", description: "Ouvrir 2 packs aujourd’hui", cadence: "DAILY", eventType: "OPEN_PACK", target: 2, creditReward: 140n, xpReward: 50 }),
    quest({ key: "daily-battle-win-1", title: "Premier duel", description: "Gagner 1 combat aujourd’hui", cadence: "DAILY", eventType: "BATTLE_WIN", target: 1, creditReward: 180n, xpReward: 65 }),
    quest({ key: "daily-list-1", title: "Bibliothécaire", description: "Mettre 1 carte en vente aujourd’hui", cadence: "DAILY", eventType: "LIST_CARD", target: 1, creditReward: 140n, xpReward: 50 }),
    quest({ key: "weekly-basic-12", title: "Collection courante", description: "Obtenir 12 cartes Basiques cette semaine", cadence: "WEEKLY", eventType: "OBTAIN_CARD", target: 12, creditReward: 750n, xpReward: 280, metadata: { rarity: "BASIC" } }),
    quest({ key: "weekly-open-10", title: "Archiviste", description: "Ouvrir 10 packs cette semaine", cadence: "WEEKLY", eventType: "OPEN_PACK", target: 10, creditReward: 900n, xpReward: 320, packReward: 1 }),
    quest({ key: "weekly-win-3", title: "Duelliste", description: "Gagner 3 combats cette semaine", cadence: "WEEKLY", eventType: "BATTLE_WIN", target: 3, creditReward: 1050n, xpReward: 380 }),
    quest({ key: "weekly-sell-3", title: "Marchand d’archives", description: "Vendre 3 cartes cette semaine", cadence: "WEEKLY", eventType: "SELL_CARD", target: 3, creditReward: 1100n, xpReward: 400 }),
    quest({ key: "weekly-buy-3", title: "Bibliophile", description: "Acheter 3 cartes cette semaine", cadence: "WEEKLY", eventType: "BUY_CARD", target: 3, creditReward: 1000n, xpReward: 360 }),
  ];
  if (definitionIds.length) {
    quests.push(quest({ key: "achievement-basic-starter", title: "Fondations", description: "Posséder toutes les cartes Basiques du lot de départ", cadence: "ACHIEVEMENT", eventType: "COMPLETE_BASIC_STARTER_SET", target: definitionIds.length, creditReward: 2000n, xpReward: 700, metadata: { definitionIds } }));
  }
  return quests;
}

const legacyQuestKeys = ["daily-open-3", "daily-five-cards", "weekly-open-30", "weekly-win-10", "achievement-legendary"];

export async function upsertQuestCatalog(): Promise<void> {
  const starterBasicDefinitionIds = (await prisma.cardDefinition.findMany({ where: { active: true, rarity: "BASIC" }, select: { id: true }, orderBy: { id: "asc" } })).map((card) => card.id);
  const catalogue = buildQuestCatalog({ starterBasicDefinitionIds });
  await prisma.$transaction(async (tx) => {
    await tx.quest.updateMany({ where: { key: { in: legacyQuestKeys } }, data: { active: false } });
    for (const definition of catalogue) {
      const existing = await tx.quest.findUnique({ where: { key: definition.key } });
      await tx.quest.upsert({
        where: { key: definition.key },
        create: definition,
        update: {
          ...definition,
          // The achievement must remain a snapshot even when Wikipedia adds cards later.
          ...(definition.eventType === "COMPLETE_BASIC_STARTER_SET" && existing ? { target: existing.target, metadata: existing.metadata ?? definition.metadata } : {}),
          active: true,
        },
      });
    }
  });
}
