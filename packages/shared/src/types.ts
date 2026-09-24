export const RARITIES = [
  "BASIC",
  "COMMON",
  "ULTRA_COMMON",
  "RARE",
  "ULTRA_RARE",
  "LEGENDARY",
  "MYTHIC",
] as const;

export type Rarity = (typeof RARITIES)[number];

export interface RarityFactors {
  culturalImportance: number;
  wikipediaQuality: number;
  longTermPopularity: number;
  franceInterest: number;
  internetInfluence: number;
  historicalImportance: number;
  uniqueness: number;
  communityInterest: number;
  stabilityBonus: number;
  iconicStatus: number;
  evidenceConfidence: number;
  commonnessPenalty: number;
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
