import type { ArticleSignals, Rarity, RarityFactors, RarityResult } from "./types.js";

export const RARITY_ENGINE_VERSION = "rarity-fr-v4-popularity";

const clamp = (value: number) => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
const logNorm = (value: number, ceiling: number) => clamp(Math.log1p(Math.max(0, value)) / Math.log1p(ceiling));

// Calibrated against the French catalogue. The fractions of the current pool
// are documented in docs/rarity-engine.md and verified after a full regrade.
export const RARITY_SCORE_CUTOFFS = Object.freeze({
	COMMON: 0.2065,
	ULTRA_COMMON: 0.2762,
	RARE: 0.3387,
	ULTRA_RARE: 0.4155,
	LEGENDARY: 0.5099,
	MYTHIC: 0.6226,
});

export function rarityFromScore(score: number): Rarity {
	if (score >= RARITY_SCORE_CUTOFFS.MYTHIC) return "MYTHIC";
	if (score >= RARITY_SCORE_CUTOFFS.LEGENDARY) return "LEGENDARY";
	if (score >= RARITY_SCORE_CUTOFFS.ULTRA_RARE) return "ULTRA_RARE";
	if (score >= RARITY_SCORE_CUTOFFS.RARE) return "RARE";
	if (score >= RARITY_SCORE_CUTOFFS.ULTRA_COMMON) return "ULTRA_COMMON";
	if (score >= RARITY_SCORE_CUTOFFS.COMMON) return "COMMON";
	return "BASIC";
}

export function calculateRarity(signals: ArticleSignals): RarityResult {
	const references = logNorm(signals.referenceCount, 300);
	const articleDepth = logNorm(signals.articleLength, 100_000);
	const quality = clamp(signals.qualitySignal);
	const reach = Math.max(logNorm(signals.incomingLinks, 10_000), logNorm(signals.languageCount, 200), logNorm(signals.wikidataSitelinks, 300));
	const culture = clamp(signals.culturalSignal);
	const history = clamp(signals.historicalSignal);
	const france = clamp(signals.franceRelevance);
	const uniqueness = clamp(signals.uniquenessSignal);

	// These independent signals keep the catalogue playable before pageview
	// dumps are supplied. Length alone contributes at most 18% of the score.
	const offline = references * 0.24 + articleDepth * 0.18 + quality * 0.2 + reach * 0.12 + culture * 0.1 + history * 0.08 + france * 0.05 + uniqueness * 0.03;

	const annual = Math.max(0, signals.avgDailyViews365d);
	const recent = Math.max(0, signals.avgDailyViews90d);
	const cappedRecent = annual > 0 ? Math.min(recent, annual * 2) : recent;
	const volatility = recent > 0 ? clamp(signals.viewsStdDev90d / recent) : 0;
	const popularity = clamp(logNorm(annual, 20_000) * 0.85 + logNorm(cappedRecent, 20_000) * 0.15 * (1 - volatility * 0.5));
	const score = clamp(offline + (1 - offline) * popularity * 0.34);
	const rarityScore = Number(score.toFixed(6));
	const factors: RarityFactors = {
		popularity,
		pageviewsAvailable: annual > 0 || recent > 0 ? 1 : 0,
		references,
		articleDepth,
		quality,
		reach,
		culture,
		history,
		france,
		uniqueness,
	};
	return {
		rarityScore,
		rarity: rarityFromScore(rarityScore),
		rarityVersion: RARITY_ENGINE_VERSION,
		factors,
	};
}
