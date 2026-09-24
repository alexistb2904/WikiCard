import type { PackDropRates, Rarity } from "./types.js";

export const DEFAULT_GAME_CONFIG = Object.freeze({
	packMax: 20,
	packsPerMinute: 2,
	cardsPerPack: 5,
	pityThreshold: 20,
	pityMinimumRarity: "ULTRA_RARE" as Rarity,
	auctionAntiSnipeWindowSeconds: 30,
	auctionAntiSnipeExtensionSeconds: 45,
	battleDeckSize: 5,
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
