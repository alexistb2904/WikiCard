import assert from "node:assert/strict";
import test from "node:test";
import { BATTLE_ROUND_RULES, battleRuleForRound, resolveBattleRound } from "../dist/battle-engine.js";

test("battle round is deterministic for seed and round", () => {
	const a = { playerId: "a", card: { id: "1", attack: 8000, defense: 4500, power: 6500 } };
	const b = { playerId: "b", card: { id: "2", attack: 5000, defense: 7800, power: 6400 } };
	assert.deepEqual(resolveBattleRound(1, a, b, 1234), resolveBattleRound(1, a, b, 1234));
});

test("five battle rounds expose five distinct strategic rules", () => {
	assert.equal(BATTLE_ROUND_RULES.length, 5);
	assert.deepEqual(
		Array.from({ length: 5 }, (_, index) => battleRuleForRound(index + 1).key),
		["ASSAULT", "FORTRESS", "POWER", "TACTIC", "FINAL"]
	);
});

test("round rules materially change which stat matters", () => {
	const attacker = { playerId: "a", card: { id: "1", attack: 9000, defense: 1000, power: 4500 } };
	const defender = { playerId: "b", card: { id: "2", attack: 1000, defense: 9000, power: 4500 } };
	const assault = resolveBattleRound(1, attacker, defender, 42);
	const fortress = resolveBattleRound(2, attacker, defender, 42);
	assert.equal(assault.winnerId, "a");
	assert.equal(fortress.winnerId, "b");
});
