import assert from "node:assert/strict";
import test from "node:test";
import {
  advanceOpening,
  beginOpening,
  completeGathering,
  initialOpeningState,
  revealClass,
} from "../src/lib/opening-flow.ts";

test("begin opening selects the first card", () => {
  assert.deepEqual(beginOpening(5), { phase: "revealing", index: 0, gathering: false });
});

test("advance opening increments exactly one card", () => {
  const state = beginOpening(5);
  assert.deepEqual(advanceOpening(state, 5), { phase: "revealing", index: 1, gathering: false });
});

test("advancing the final card enters gathering and extra advance is idempotent", () => {
  const finalVisible = { phase: "revealing" as const, index: 4, gathering: false };
  const gathering = advanceOpening(finalVisible, 5);
  assert.deepEqual(gathering, { phase: "revealing", index: 4, gathering: true });
  assert.deepEqual(advanceOpening(gathering, 5), gathering);
});

test("completing gathering enters summary", () => {
  assert.deepEqual(
    completeGathering({ phase: "revealing", index: 4, gathering: true }),
    { phase: "summary", index: 4, gathering: false },
  );
});

test("rarity reveal classes are deterministic", () => {
  assert.equal(revealClass("BASIC"), "standard");
  assert.equal(revealClass("COMMON"), "standard");
  assert.equal(revealClass("ULTRA_COMMON"), "standard");
  assert.equal(revealClass("RARE"), "rare");
  assert.equal(revealClass("ULTRA_RARE"), "epic");
  assert.equal(revealClass("LEGENDARY"), "epic");
  assert.equal(revealClass("MYTHIC"), "jackpot");
});

test("zero-card payload is summary-safe", () => {
  assert.deepEqual(initialOpeningState(), { phase: "sealed", index: -1, gathering: false });
  assert.deepEqual(beginOpening(0), { phase: "summary", index: -1, gathering: false });
});
