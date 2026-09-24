import type { ArticleSignals, Rarity, RarityFactors, RarityResult } from "./types.js";

export const RARITY_ENGINE_VERSION = "rarity-fr-v3-cult";

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const logNorm = (value: number, pivot: number) => clamp(Math.log10(1 + Math.max(0, value)) / Math.log10(1 + pivot));
const saturating = (value: number, scale: number) => clamp(1 - Math.exp(-Math.max(0, value) / scale));

export function rarityFromScore(score: number): Rarity {
  if (score >= 0.89) return "MYTHIC";
  if (score >= 0.78) return "LEGENDARY";
  if (score >= 0.67) return "ULTRA_RARE";
  if (score >= 0.55) return "RARE";
  if (score >= 0.42) return "ULTRA_COMMON";
  if (score >= 0.27) return "COMMON";
  return "BASIC";
}

function downgrade(rarity: Rarity): Rarity {
  const order: Rarity[] = ["BASIC", "COMMON", "ULTRA_COMMON", "RARE", "ULTRA_RARE", "LEGENDARY", "MYTHIC"];
  return order[Math.max(0, order.indexOf(rarity) - 1)] ?? "BASIC";
}

export function calculateRarity(signals: ArticleSignals): RarityResult {
  const popularity365 = logNorm(signals.avgDailyViews365d, 50_000);
  const popularity90 = logNorm(signals.avgDailyViews90d, 60_000);
  const volatility = signals.avgDailyViews90d <= 0
    ? 0
    : clamp(signals.viewsStdDev90d / signals.avgDailyViews90d, 0, 3) / 3;
  const stability = clamp((1 - volatility) * 0.62 + saturating(signals.ageDays, 3650) * 0.38);

  const encyclopediaDepth = clamp(
    logNorm(signals.articleLength, 120_000) * 0.27 +
      logNorm(signals.referenceCount, 500) * 0.24 +
      logNorm(signals.incomingLinks, 15_000) * 0.19 +
      logNorm(signals.languageCount, 300) * 0.15 +
      clamp(signals.qualitySignal) * 0.15,
  );
  const globalReach = clamp(logNorm(signals.wikidataSitelinks, 400) * 0.55 + logNorm(signals.languageCount, 300) * 0.45);
  const linkReach = logNorm(signals.incomingLinks, 15_000);
  const longTermPopularity = clamp(popularity365 * 0.86 + popularity90 * 0.14);
  const historicalImportance = clamp(signals.historicalSignal * 0.48 + globalReach * 0.34 + stability * 0.18);
  const culturalImportance = clamp(
    signals.culturalSignal * 0.40 +
      globalReach * 0.28 +
      signals.franceRelevance * 0.17 +
      signals.historicalSignal * 0.15,
  );
  const franceInterest = clamp(signals.franceRelevance * 0.60 + popularity365 * 0.28 + signals.culturalSignal * 0.12);
  const internetInfluence = clamp(signals.internetSignal * 0.46 + popularity90 * 0.54);
  const uniqueness = clamp(signals.uniquenessSignal * 0.75 + historicalImportance * 0.15 + encyclopediaDepth * 0.10);
  const communityInterest = clamp(linkReach * 0.72 + globalReach * 0.28);

  const evidenceCoverage = (
    (signals.avgDailyViews365d > 0 ? 0.24 : 0) +
    (signals.incomingLinks > 0 ? 0.18 : 0) +
    (signals.languageCount > 0 || signals.wikidataSitelinks > 0 ? 0.18 : 0) +
    (signals.ageDays > 0 ? 0.14 : 0) +
    (signals.referenceCount > 0 ? 0.10 : 0) +
    (signals.articleLength > 0 ? 0.08 : 0) +
    (signals.qualitySignal > 0 ? 0.08 : 0)
  );
  const evidenceConfidence = clamp(0.28 + evidenceCoverage * 0.62 + encyclopediaDepth * 0.10);

  const iconicStatus = clamp(
    longTermPopularity * 0.30 +
      culturalImportance * 0.24 +
      franceInterest * 0.18 +
      globalReach * 0.12 +
      communityInterest * 0.08 +
      stability * 0.08,
  );

  // A broad or currently viral subject is not automatically a premium collectible.
  // This penalty is deliberately small: it prevents one-dimensional popularity
  // from dominating without turning the score into a subjective sentiment meter.
  const commonnessPenalty = clamp(
    (1 - uniqueness) * 0.08 +
      (longTermPopularity > 0.75 && culturalImportance < 0.40 ? 0.08 : 0) +
      (popularity365 > 0.85 && encyclopediaDepth < 0.35 ? 0.05 : 0),
    0,
    0.18,
  );

  const factors: RarityFactors = {
    culturalImportance,
    wikipediaQuality: encyclopediaDepth,
    longTermPopularity,
    franceInterest,
    internetInfluence,
    historicalImportance,
    uniqueness,
    communityInterest,
    stabilityBonus: stability,
    iconicStatus,
    evidenceConfidence,
    commonnessPenalty,
  };

  let score = clamp(
    iconicStatus * 0.25 +
      culturalImportance * 0.13 +
      encyclopediaDepth * 0.10 +
      longTermPopularity * 0.20 +
      franceInterest * 0.10 +
      internetInfluence * 0.03 +
      historicalImportance * 0.06 +
      uniqueness * 0.05 +
      communityInterest * 0.06 +
      stability * 0.02 -
      commonnessPenalty,
  );

  // Dump-only cards have useful semantic/quality signals but no pageview,
  // backlinks, age or global reach yet. They can be playable immediately,
  // but premium tiers remain reserved for hydrated evidence.
  if (evidenceCoverage < 0.45) score = Math.min(score, 0.74);

  const rarityScore = Number(clamp(score).toFixed(6));
  let rarity = rarityFromScore(rarityScore);

  if (rarity === "MYTHIC") {
    const mythicEvidence =
      iconicStatus >= 0.82 &&
      evidenceConfidence >= 0.72 &&
      longTermPopularity >= 0.65 &&
      Math.max(culturalImportance, historicalImportance, franceInterest) >= 0.72;
    if (!mythicEvidence) rarity = downgrade(rarity);
  }
  if (rarity === "LEGENDARY") {
    const legendaryEvidence =
      iconicStatus >= 0.66 &&
      evidenceConfidence >= 0.58 &&
      uniqueness >= 0.35 &&
      (longTermPopularity >= 0.48 || culturalImportance >= 0.78 || historicalImportance >= 0.82);
    if (!legendaryEvidence) rarity = downgrade(rarity);
  }

  return { rarityScore, rarity, rarityVersion: RARITY_ENGINE_VERSION, factors };
}
