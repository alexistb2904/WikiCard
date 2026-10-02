export const RARITIES = ["BASIC", "COMMON", "ULTRA_COMMON", "RARE", "ULTRA_RARE", "LEGENDARY", "MYTHIC"] as const;

export type Rarity = (typeof RARITIES)[number];

export interface RarityFactors {
	popularity: number;
	pageviewsAvailable: number;
	references: number;
	articleDepth: number;
	quality: number;
	reach: number;
	culture: number;
	history: number;
	france: number;
	uniqueness: number;
}

export interface ArticleSignals {
	avgDailyViews90d: number;
	avgDailyViews365d: number;
	viewsStdDev90d: number;
	articleLength: number;
	languageCount: number;
	incomingLinks: number;
	referenceCount: number;
	categoryCount: number;
	ageDays: number;
	wikidataSitelinks: number;
	franceRelevance: number;
	culturalSignal: number;
	historicalSignal: number;
	internetSignal: number;
	uniquenessSignal: number;
	qualitySignal: number;
}

export interface CardStats {
	attack: number;
	defense: number;
	power: number;
}

export interface RarityResult {
	rarityScore: number;
	rarity: Rarity;
	rarityVersion: string;
	factors: RarityFactors;
}

export interface PackDropRates {
	BASIC: number;
	COMMON: number;
	ULTRA_COMMON: number;
	RARE: number;
	ULTRA_RARE: number;
	LEGENDARY: number;
	MYTHIC: number;
}
