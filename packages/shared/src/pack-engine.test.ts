import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_DROP_RATES } from "../dist/config.js";
import { SeededRandom, applyPity, drawRarity, validateDropRates } from "../dist/pack-engine.js";

test("premium drops are scarce and all odds add up to 100 percent", () => {
	validateDropRates(DEFAULT_DROP_RATES);
	assert.equal(DEFAULT_DROP_RATES.LEGENDARY, 0.45);
	assert.equal(DEFAULT_DROP_RATES.MYTHIC, 0.05);
});

test("pack rarity draws are reproducible", () => {
	const a = new SeededRandom(42);
	const b = new SeededRandom(42);
	const first = Array.from({ length: 20 }, () => drawRarity(DEFAULT_DROP_RATES, a));
	const second = Array.from({ length: 20 }, () => drawRarity(DEFAULT_DROP_RATES, b));
	assert.deepEqual(first, second);
});

test("pity never downgrades a card", () => {
	assert.equal(applyPity("COMMON", 20, 20, "ULTRA_RARE"), "ULTRA_RARE");
	assert.equal(applyPity("LEGENDARY", 20, 20, "ULTRA_RARE"), "LEGENDARY");
});
