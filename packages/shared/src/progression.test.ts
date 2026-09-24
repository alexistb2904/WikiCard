import assert from "node:assert/strict";
import test from "node:test";
import { levelFromXp, xpProgress } from "../dist/progression.js";

test("xp maps to deterministic 100-xp level thresholds", () => {
	assert.equal(levelFromXp(0), 1);
	assert.equal(levelFromXp(99), 1);
	assert.equal(levelFromXp(100), 2);
	assert.equal(levelFromXp(999), 10);
});

test("xp progress exposes current level progress", () => {
	assert.deepEqual(xpProgress(245), {
		level: 3,
		currentLevelStart: 200,
		nextLevelAt: 300,
		current: 45,
		required: 100,
	});
});
