import type { PackDropRates, Rarity } from "./types.js";

export type PackGrade = "USER" | "VIP" | "ADMIN";
export type PackGradeRule = {
	maxPacks: number;
	packEveryMinutes: number;
};

export type RecycleRewardRule = {
	minCredits: number;
	maxCredits: number;
	statDivisor: number;
};

export const DEFAULT_PACK_RULES: Record<PackGrade, PackGradeRule> = Object.freeze({
	USER: Object.freeze({ maxPacks: 20, packEveryMinutes: 0.5 }),
	VIP: Object.freeze({ maxPacks: 30, packEveryMinutes: 0.5 }),
	ADMIN: Object.freeze({ maxPacks: 50, packEveryMinutes: 0.25 }),
});

export const DEFAULT_GAME_CONFIG = Object.freeze({
	packMax: 20,
	packsPerMinute: 2,
	packRulesByRole: DEFAULT_PACK_RULES,
	cardsPerPack: 5,
	pityThreshold: 20,
	pityMinimumRarity: "ULTRA_RARE" as Rarity,
	auctionAntiSnipeWindowSeconds: 30,
	auctionAntiSnipeExtensionSeconds: 45,
	battleDeckSize: 5,
	serverCardSaleEnabled: true,
	serverCardSaleDiscountPercent: 95,
	recycleRewards: Object.freeze({
		minCredits: 1,
		maxCredits: 10,
		statDivisor: 3000,
	} satisfies RecycleRewardRule),
});

export const DEFAULT_DROP_RATES: PackDropRates = Object.freeze({
	BASIC: 42,
	COMMON: 30,
	ULTRA_COMMON: 17,
	RARE: 8,
	ULTRA_RARE: 2.5,
	LEGENDARY: 0.45,
	MYTHIC: 0.05,
});

export const RARITY_RANK: Record<Rarity, number> = {
	BASIC: 0,
	COMMON: 1,
	ULTRA_COMMON: 2,
	RARE: 3,
	ULTRA_RARE: 4,
	LEGENDARY: 5,
	MYTHIC: 6,
};
