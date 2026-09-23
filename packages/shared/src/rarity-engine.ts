import type { ArticleSignals, Rarity, RarityFactors, RarityResult } from "./types.ts";

export const RARITY_ENGINE_VERSION = "rarity-fr-v1";

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const logNorm = (value: number, pivot: number) => clamp(Math.log10(1 + Math.max(0, value)) / Math.log10(1 + pivot));
const saturating = (value: number, scale: number) => clamp(1 - Math.exp(-Math.max(0, value) / scale));

export function rarityFromScore(score: number): Rarity {
  if (score >= 0.88) return "MYTHIC";
  if (score >= 0.78) return "LEGENDARY";
  if (score >= 0.67) return "ULTRA_RARE";
  if (score >= 0.55) return "RARE";
  if (score >= 0.42) return "ULTRA_COMMON";
  if (score >= 0.27) return "COMMON";
  return "BASIC";
}

export function calculateRarity(signals: ArticleSignals): RarityResult {
  const popularity365 = logNorm(signals.avgDailyViews365d, 100_000);
  const popularity90 = logNorm(signals.avgDailyViews90d, 120_000);
  const volatility = signals.avgDailyViews90d <= 0 ? 0 : clamp(signals.viewsStdDev90d / signals.avgDailyViews90d, 0, 3) / 3;
  const stability = clamp((1 - volatility) * 0.65 + saturating(signals.ageDays, 3650) * 0.35);
  const encyclopediaDepth = clamp(
    logNorm(signals.articleLength, 120_000) * 0.28 +
      logNorm(signals.referenceCount, 500) * 0.24 +
      logNorm(signals.incomingLinks, 15_000) * 0.20 +
      logNorm(signals.languageCount, 300) * 0.18 +
      clamp(signals.qualitySignal) * 0.10,
  );
  const globalReach = clamp(logNorm(signals.wikidataSitelinks, 400) * 0.55 + logNorm(signals.languageCount, 300) * 0.45);

  const factors: RarityFactors = {
    culturalImportance: clamp(signals.culturalSignal * 0.60 + globalReach * 0.40),
    wikipediaQuality: encyclopediaDepth,
    longTermPopularity: clamp(popularity365 * 0.72 + popularity90 * 0.28),
    franceInterest: clamp(signals.franceRelevance * 0.55 + popularity365 * 0.45),
    internetInfluence: clamp(signals.internetSignal * 0.65 + popularity90 * 0.35),
    historicalImportance: clamp(signals.historicalSignal * 0.72 + globalReach * 0.28),
    uniqueness: clamp(signals.uniquenessSignal * 0.7 + saturating(signals.categoryCount, 35) * 0.3),
    communityInterest: clamp(logNorm(signals.incomingLinks, 15_000) * 0.55 + globalReach * 0.45),
    stabilityBonus: stability,
  };

  // France-first weighting: all pageview metrics come from fr.wikipedia and franceInterest receives a material weight.
  const score =
    factors.culturalImportance * 0.16 +
    factors.wikipediaQuality * 0.13 +
    factors.longTermPopularity * 0.17 +
    factors.franceInterest * 0.16 +
    factors.internetInfluence * 0.08 +
    factors.historicalImportance * 0.10 +
    factors.uniqueness * 0.06 +
    factors.communityInterest * 0.08 +
    factors.stabilityBonus * 0.06;

  const rarityScore = Number(clamp(score).toFixed(6));
  return { rarityScore, rarity: rarityFromScore(rarityScore), rarityVersion: RARITY_ENGINE_VERSION, factors };
}
