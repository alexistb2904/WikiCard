import { createHash } from "node:crypto";
import { prisma } from "../lib/prisma.js";

type Cadence = "DAILY" | "WEEKLY";
type Template = {
	id: string;
	eventType: string;
	title: string;
	description: string;
	target: number;
	credits: bigint;
	xp: number;
	metadata?: { rarity: "BASIC" };
};

// Economy v4: five daily quests should yield roughly 3k-4k credits when all are completed.
// This keeps premium packs (15k-25k) aspirational without making the shop feel unreachable.
const daily: Template[] = [
	{ id: "pack-1", eventType: "OPEN_PACK", title: "Premier tirage", description: "Ouvrir 1 pack.", target: 1, credits: 450n, xp: 25 },
	{ id: "pack-2", eventType: "OPEN_PACK", title: "Double ouverture", description: "Ouvrir 2 packs.", target: 2, credits: 700n, xp: 40 },
	{ id: "cards-4", eventType: "OBTAIN_CARD", title: "Nouvel arrivage", description: "Obtenir 4 cartes.", target: 4, credits: 450n, xp: 30 },
	{ id: "cards-7", eventType: "OBTAIN_CARD", title: "Remplir l’album", description: "Obtenir 7 cartes.", target: 7, credits: 650n, xp: 45 },
	{ id: "basic-3", eventType: "OBTAIN_CARD", title: "Fondations", description: "Obtenir 3 cartes basiques.", target: 3, credits: 550n, xp: 35, metadata: { rarity: "BASIC" } },
	{ id: "battle-1", eventType: "BATTLE_WIN", title: "Prendre l’avantage", description: "Gagner 1 combat.", target: 1, credits: 900n, xp: 50 },
	{ id: "list-1", eventType: "LIST_CARD", title: "Mettre en vitrine", description: "Mettre 1 carte aux enchères.", target: 1, credits: 500n, xp: 30 },
	{ id: "list-2", eventType: "LIST_CARD", title: "Marché actif", description: "Mettre 2 cartes aux enchères.", target: 2, credits: 750n, xp: 45 },
	{ id: "sell-1", eventType: "SELL_CARD", title: "Première vente", description: "Vendre 1 carte.", target: 1, credits: 1000n, xp: 50 },
	{ id: "buy-1", eventType: "BUY_CARD", title: "Bonne pioche", description: "Acheter 1 carte aux enchères.", target: 1, credits: 800n, xp: 40 },
];

const weekly: Template[] = [
	{ id: "pack-12", eventType: "OPEN_PACK", title: "Semaine d’ouverture", description: "Ouvrir 12 packs cette semaine.", target: 12, credits: 3500n, xp: 150 },
	{ id: "pack-18", eventType: "OPEN_PACK", title: "Marathon de packs", description: "Ouvrir 18 packs cette semaine.", target: 18, credits: 5000n, xp: 210 },
	{ id: "cards-35", eventType: "OBTAIN_CARD", title: "Collectionneur assidu", description: "Obtenir 35 cartes cette semaine.", target: 35, credits: 3800n, xp: 170 },
	{ id: "basic-20", eventType: "OBTAIN_CARD", title: "Archiviste", description: "Obtenir 20 cartes basiques cette semaine.", target: 20, credits: 3200n, xp: 150, metadata: { rarity: "BASIC" } },
	{ id: "battle-6", eventType: "BATTLE_WIN", title: "Dominer l’arène", description: "Gagner 6 combats cette semaine.", target: 6, credits: 6000n, xp: 250 },
	{ id: "sell-6", eventType: "SELL_CARD", title: "Marchand confirmé", description: "Vendre 6 cartes cette semaine.", target: 6, credits: 5200n, xp: 210 },
	{ id: "buy-6", eventType: "BUY_CARD", title: "Chasseur d’enchères", description: "Acheter 6 cartes cette semaine.", target: 6, credits: 4800n, xp: 200 },
	{ id: "list-10", eventType: "LIST_CARD", title: "Tenir l’étal", description: "Mettre 10 cartes aux enchères cette semaine.", target: 10, credits: 4000n, xp: 180 },
];

const collectionRarities = [
	{ rarity: "BASIC", label: "de rareté basique", title: "Fondations absolues", credits: 250_000n, xp: 5_000, packs: 10 },
	{ rarity: "COMMON", label: "de rareté commune", title: "Collection commune complète", credits: 500_000n, xp: 8_000, packs: 15 },
	{ rarity: "ULTRA_COMMON", label: "de rareté ultra-commune", title: "Toutes les ultra-communes", credits: 750_000n, xp: 12_000, packs: 20 },
	{ rarity: "RARE", label: "de rareté rare", title: "Galerie des rares", credits: 1_500_000n, xp: 20_000, packs: 30 },
	{ rarity: "ULTRA_RARE", label: "de rareté ultra-rare", title: "Archive ultra-rare", credits: 3_000_000n, xp: 35_000, packs: 50 },
	{ rarity: "LEGENDARY", label: "de rareté légendaire", title: "Panthéon légendaire", credits: 7_500_000n, xp: 75_000, packs: 100 },
	{ rarity: "MYTHIC", label: "de rareté mythique", title: "Collection mythique absolue", credits: 15_000_000n, xp: 150_000, packs: 200 },
] as const;

export type PermanentCollectionRarity = (typeof collectionRarities)[number]["rarity"];

export function buildPermanentCollectionQuestCatalog(
	counts: Partial<Record<PermanentCollectionRarity, number>>,
	total: number
) {
	const rarityQuests = collectionRarities.map((entry) => {
		const target = Math.max(1, counts[entry.rarity] ?? 0);
		return {
			key: `collection-completion-v1:${entry.rarity}`,
			title: entry.title,
			description: `Posséder au moins un exemplaire de chaque carte ${entry.label} disponible dans WikiCard.`,
			cadence: "ACHIEVEMENT" as const,
			eventType: "COLLECT_RARITY_SET" as const,
			target,
			creditReward: entry.credits,
			xpReward: entry.xp,
			packReward: entry.packs,
			metadata: { collectionScope: "RARITY" as const, rarity: entry.rarity },
			active: true,
		};
	});
	const masterTarget = Math.max(1, total);
	return [
		...rarityQuests,
		{
			key: "collection-completion-v1:ALL",
			title: "WikiCard : collection absolue",
			description: "Posséder au moins un exemplaire de chaque carte disponible dans WikiCard, toutes raretés confondues.",
			cadence: "ACHIEVEMENT" as const,
			eventType: "COLLECT_ALL_CARDS" as const,
			target: masterTarget,
			creditReward: 50_000_000n,
			xpReward: 500_000,
			packReward: 500,
			metadata: { collectionScope: "ALL" as const },
			active: true,
		},
	];
}

export function questPeriod(cadence: Cadence, now = new Date()): string {
	if (cadence === "DAILY") return now.toISOString().slice(0, 10);
	const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
	date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
	const year = date.getUTCFullYear();
	const week = Math.ceil(((date.getTime() - Date.UTC(year, 0, 1)) / 86_400_000 + 1) / 7);
	return `${year}-W${String(week).padStart(2, "0")}`;
}

function pick(templates: Template[], cadence: Cadence, count: number, now: Date) {
	const period = questPeriod(cadence, now);
	const ranked = templates
		.map((template) => ({
			template,
			hash: createHash("sha256").update(`${period}:${template.id}`).digest("hex"),
		}))
		.sort((a, b) => a.hash.localeCompare(b.hash));

	const selected: typeof ranked = [];
	const usedEventTypes = new Set<string>();
	for (const candidate of ranked) {
		if (selected.length >= count) break;
		if (usedEventTypes.has(candidate.template.eventType)) continue;
		selected.push(candidate);
		usedEventTypes.add(candidate.template.eventType);
	}
	for (const candidate of ranked) {
		if (selected.length >= count) break;
		if (!selected.includes(candidate)) selected.push(candidate);
	}

	return selected.map(({ template }) => ({
		key: `procedural-v3:${cadence}:${period}:${template.id}`,
		title: template.title,
		description: template.description,
		cadence,
		eventType: template.eventType,
		target: template.target,
		creditReward: template.credits,
		xpReward: template.xp,
		packReward: 0,
		metadata: template.metadata ?? {},
		active: true,
	}));
}

export function buildQuestCatalog(now = new Date()) {
	return [...pick(daily, "DAILY", 5, now), ...pick(weekly, "WEEKLY", 3, now)];
}

let loadedPeriod = "";
let loading: Promise<void> | undefined;

export async function ensureQuestCatalog(now = new Date()): Promise<void> {
	const period = `${questPeriod("DAILY", now)}:${questPeriod("WEEKLY", now)}`;
	if (loadedPeriod === period) return;
	if (loading) {
		await loading;
		if (loadedPeriod === period) return;
	}
	loading = prisma
		.$transaction(async (tx) => {
			await tx.$executeRaw`SELECT pg_advisory_xact_lock(71549012)`;
			const rarityCounts = await tx.cardDefinition.groupBy({
				by: ["rarity"],
				where: {
					active: true,
					article: { description: { not: null }, extract: { not: null }, articleLength: { gte: 500 } },
					NOT: [{ article: { extract: "" } }, { article: { description: "" } }],
				},
				_count: { _all: true },
			});
			const counts = Object.fromEntries(rarityCounts.map((entry) => [entry.rarity, entry._count._all])) as Partial<Record<PermanentCollectionRarity, number>>;
			const total = rarityCounts.reduce((sum, entry) => sum + entry._count._all, 0);
			const catalogue = [...buildQuestCatalog(now), ...buildPermanentCollectionQuestCatalog(counts, total)];
			await tx.quest.updateMany({ where: { active: true, key: { notIn: catalogue.map((quest) => quest.key) } }, data: { active: false } });
			for (const quest of catalogue) {
				const { key, ...questData } = quest;
				await tx.quest.upsert({ where: { key }, create: { key, ...questData }, update: questData });
			}
		})
		.then(() => {
			loadedPeriod = period;
		})
		.finally(() => {
			loading = undefined;
		});
	await loading;
}
