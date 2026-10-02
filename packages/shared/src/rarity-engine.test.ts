import assert from "node:assert/strict";
import test from "node:test";
import { calculateRarity, rarityFromScore } from "../dist/rarity-engine.js";
import type { ArticleSignals } from "../dist/types.js";

const ordinary: ArticleSignals = {
	avgDailyViews90d: 0,
	avgDailyViews365d: 0,
	viewsStdDev90d: 0,
	articleLength: 4_000,
	languageCount: 0,
	incomingLinks: 0,
	referenceCount: 2,
	categoryCount: 4,
	ageDays: 0,
	wikidataSitelinks: 0,
	franceRelevance: 0,
	culturalSignal: 0,
	historicalSignal: 0,
	internetSignal: 0,
	uniquenessSignal: 0.2,
	qualitySignal: 0.08,
};

test("rarity is deterministic and ordinary articles remain accessible", () => {
	const result = calculateRarity(ordinary);
	assert.deepEqual(result, calculateRarity(ordinary));
	assert.ok(["BASIC", "COMMON", "ULTRA_COMMON"].includes(result.rarity));
});

test("more sustained views never lower the score and can promote a card", () => {
	const quiet = calculateRarity(ordinary);
	const followed = calculateRarity({ ...ordinary, avgDailyViews365d: 1_000, avgDailyViews90d: 1_000 });
	const famous = calculateRarity({ ...ordinary, avgDailyViews365d: 20_000, avgDailyViews90d: 20_000 });
	assert.ok(quiet.rarityScore < followed.rarityScore);
	assert.ok(followed.rarityScore < famous.rarityScore);
});

test("a short view spike counts less than durable interest", () => {
	const stable = calculateRarity({ ...ordinary, avgDailyViews365d: 2_000, avgDailyViews90d: 2_000 });
	const spike = calculateRarity({ ...ordinary, avgDailyViews365d: 100, avgDailyViews90d: 20_000, viewsStdDev90d: 20_000 });
	assert.ok(stable.rarityScore > spike.rarityScore);
});

test("strong offline evidence can populate premium tiers while views are missing", () => {
	const substantial = calculateRarity({
		...ordinary,
		articleLength: 180_000,
		referenceCount: 350,
		qualitySignal: 0.9,
		culturalSignal: 0.8,
		historicalSignal: 0.7,
		franceRelevance: 0.8,
		uniquenessSignal: 0.9,
		languageCount: 100,
		wikidataSitelinks: 150,
	});
	assert.ok(["LEGENDARY", "MYTHIC"].includes(substantial.rarity));
	assert.equal(substantial.factors.pageviewsAvailable, 0);
});

test("a very long but unreferenced article cannot become mythic alone", () => {
	const long = calculateRarity({ ...ordinary, articleLength: 400_000 });
	assert.notEqual(long.rarity, "MYTHIC");
});

test("all seven tiers are reachable from calibrated score boundaries", () => {
	assert.deepEqual([0, 0.22, 0.3, 0.37, 0.45, 0.55, 0.7].map(rarityFromScore), ["BASIC", "COMMON", "ULTRA_COMMON", "RARE", "ULTRA_RARE", "LEGENDARY", "MYTHIC"]);
	assert.equal(rarityFromScore(0.2), "BASIC");
	assert.equal(rarityFromScore(0.62), "LEGENDARY");
});
