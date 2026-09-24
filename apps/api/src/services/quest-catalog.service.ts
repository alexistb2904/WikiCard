import { createHash } from "node:crypto";
import { prisma } from "../lib/prisma.js";

type Cadence = "DAILY" | "WEEKLY";
type Template = { eventType: string; title: string; target: number; credits: bigint; xp: number; metadata?: { rarity: "BASIC" } };

const daily: Template[] = [
	{ eventType: "OPEN_PACK", title: "Ouvrir un pack", target: 1, credits: 40n, xp: 15 },
	{ eventType: "OBTAIN_CARD", title: "Obtenir des cartes", target: 3, credits: 35n, xp: 15 },
	{ eventType: "OBTAIN_CARD", title: "Obtenir des cartes basiques", target: 2, credits: 35n, xp: 20, metadata: { rarity: "BASIC" } },
	{ eventType: "BATTLE_WIN", title: "Gagner un combat", target: 1, credits: 80n, xp: 35 },
	{ eventType: "LIST_CARD", title: "Mettre une carte en vente", target: 1, credits: 50n, xp: 20 },
];
const weekly: Template[] = [
	{ eventType: "OPEN_PACK", title: "Ouvrir des packs", target: 5, credits: 110n, xp: 60 },
	{ eventType: "OBTAIN_CARD", title: "Obtenir des cartes", target: 15, credits: 100n, xp: 55 },
	{ eventType: "OBTAIN_CARD", title: "Obtenir des cartes basiques", target: 10, credits: 90n, xp: 50, metadata: { rarity: "BASIC" } },
	{ eventType: "BATTLE_WIN", title: "Gagner des combats", target: 3, credits: 150n, xp: 90 },
	{ eventType: "SELL_CARD", title: "Vendre des cartes", target: 3, credits: 120n, xp: 70 },
	{ eventType: "BUY_CARD", title: "Acheter des cartes", target: 3, credits: 120n, xp: 70 },
];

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
	return templates
		.map((template) => ({
			template,
			hash: createHash("sha256")
				.update(`${period}:${template.eventType}:${template.metadata?.rarity ?? "any"}`)
				.digest("hex"),
		}))
		.sort((a, b) => a.hash.localeCompare(b.hash))
		.slice(0, count)
		.map(({ template }) => ({
			key: `procedural-v2:${cadence}:${period}:${template.eventType}:${template.metadata?.rarity ?? "any"}`,
			title: template.title,
			description: `${template.title} ${cadence === "DAILY" ? "aujourd’hui" : "cette semaine"}.`,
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
	return [...pick(daily, "DAILY", 3, now), ...pick(weekly, "WEEKLY", 2, now)];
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
			const catalogue = buildQuestCatalog(now);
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
