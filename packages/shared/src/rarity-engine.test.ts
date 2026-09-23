import assert from "node:assert/strict";
import test from "node:test";
import { calculateRarity } from "../dist/rarity-engine.js";
import type { ArticleSignals } from "../dist/types.js";

const low: ArticleSignals = {
  avgDailyViews90d: 35, avgDailyViews365d: 28, viewsStdDev90d: 20,
  articleLength: 2_000, languageCount: 2, incomingLinks: 8, referenceCount: 2,
  categoryCount: 3, ageDays: 300, wikidataSitelinks: 2, franceRelevance: 0.1,
  culturalSignal: 0.05, historicalSignal: 0.05, internetSignal: 0.05,
  uniquenessSignal: 0.15, qualitySignal: 0.1,
};

const iconic: ArticleSignals = {
  avgDailyViews90d: 85_000, avgDailyViews365d: 65_000, viewsStdDev90d: 12_000,
  articleLength: 95_000, languageCount: 220, incomingLinks: 12_000, referenceCount: 260,
  categoryCount: 30, ageDays: 8_000, wikidataSitelinks: 290, franceRelevance: 0.95,
  culturalSignal: 0.98, historicalSignal: 0.9, internetSignal: 0.7,
  uniquenessSignal: 0.9, qualitySignal: 0.92,
};

test("rarity engine is deterministic and multi-factor", () => {
  const a = calculateRarity(iconic);
  const b = calculateRarity(iconic);
  assert.deepEqual(a, b);
  assert.ok(a.rarityScore > calculateRarity(low).rarityScore);
  assert.ok(a.factors.wikipediaQuality > 0.5);
});
