import type { ArticleSignals, CardStats, Rarity } from "./types.ts";

export const CARD_STATS_ENGINE_VERSION = "stats-fr-v1";
const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const logNorm = (value: number, pivot: number) => clamp(Math.log10(1 + Math.max(0, value)) / Math.log10(1 + pivot));

const rarityFloor: Record<Rarity, number> = {
  BASIC: 0,
  COMMON: 120,
  ULTRA_COMMON: 250,
  RARE: 380,
  ULTRA_RARE: 500,
  LEGENDARY: 650,
  MYTHIC: 800,
};

export function calculateCardStats(signals: ArticleSignals, rarity: Rarity): CardStats {
  const growth = signals.avgDailyViews365d <= 0 ? 0 : clamp((signals.avgDailyViews90d / signals.avgDailyViews365d - 0.75) / 1.75);
  const attackSignal = clamp(
    logNorm(signals.avgDailyViews90d, 120_000) * 0.30 +
      logNorm(signals.incomingLinks, 15_000) * 0.22 +
      growth * 0.16 +
      signals.culturalSignal * 0.14 +
      signals.internetSignal * 0.10 +
      signals.franceRelevance * 0.08,
  );
  const defenseSignal = clamp(
    logNorm(signals.articleLength, 120_000) * 0.25 +
      logNorm(signals.referenceCount, 500) * 0.23 +
      logNorm(signals.languageCount, 300) * 0.17 +
      clamp(signals.ageDays / 6000) * 0.13 +
      signals.qualitySignal * 0.16 +
      clamp(1 - Math.min(1, signals.viewsStdDev90d / Math.max(1, signals.avgDailyViews90d))) * 0.06,
  );

  const floor = rarityFloor[rarity];
  const attack = Math.min(10_000, Math.round(floor + attackSignal * (10_000 - floor)));
  const defense = Math.min(10_000, Math.round(floor + defenseSignal * (10_000 - floor)));
  const balanceBonus = 1 - Math.abs(attack - defense) / 10_000;
  const power = Math.min(10_000, Math.round(attack * 0.46 + defense * 0.46 + balanceBonus * 800));
  return { attack, defense, power };
}
