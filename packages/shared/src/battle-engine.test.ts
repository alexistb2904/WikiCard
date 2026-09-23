import assert from "node:assert/strict";
import test from "node:test";
import { resolveBattleRound } from "../dist/battle-engine.js";

test("battle round is deterministic for seed and round", () => {
  const a = { playerId: "a", card: { id: "1", attack: 8000, defense: 4500, power: 6500 } };
  const b = { playerId: "b", card: { id: "2", attack: 5000, defense: 7800, power: 6400 } };
  assert.deepEqual(resolveBattleRound(1, a, b, 1234), resolveBattleRound(1, a, b, 1234));
});
