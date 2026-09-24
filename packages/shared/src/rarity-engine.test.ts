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

test("a short-lived view spike cannot outweigh lasting encyclopedic interest", () => {
  const established = { ...iconic, avgDailyViews90d: 4_000, avgDailyViews365d: 5_000, viewsStdDev90d: 500 };
  const trending = { ...low, avgDailyViews90d: 80_000, avgDailyViews365d: 5_000, viewsStdDev90d: 75_000 };
  assert.ok(calculateRarity(established).rarityScore > calculateRarity(trending).rarityScore);
});

test("semantic keywords alone cannot make an obscure article legendary", () => {
  const buzzwords = { ...low, franceRelevance: 1, culturalSignal: 1, historicalSignal: 1, internetSignal: 1, uniquenessSignal: 1 };
  const buzzResult = calculateRarity(buzzwords);
  assert.ok(buzzResult.rarityScore < 0.67);
  assert.ok(!["LEGENDARY", "MYTHIC"].includes(buzzResult.rarity));
  const iconicResult = calculateRarity(iconic);
  assert.ok(iconicResult.rarityScore >= 0.78);
  assert.equal(iconicResult.rarity, "MYTHIC");
});


test("raw popularity alone does not create a legendary collectible", () => {
  const viralGeneric: ArticleSignals = {
    ...low,
    avgDailyViews90d: 120_000,
    avgDailyViews365d: 90_000,
    viewsStdDev90d: 70_000,
    incomingLinks: 200,
    languageCount: 8,
    wikidataSitelinks: 10,
    ageDays: 1_000,
    referenceCount: 5,
    articleLength: 5_000,
    qualitySignal: 0.2,
    franceRelevance: 0.1,
    culturalSignal: 0.1,
    historicalSignal: 0.05,
    internetSignal: 0.8,
    uniquenessSignal: 0.05,
  };
  const result = calculateRarity(viralGeneric);
  assert.ok(!["LEGENDARY", "MYTHIC"].includes(result.rarity));
  assert.ok(result.factors.commonnessPenalty > 0.1);
});
