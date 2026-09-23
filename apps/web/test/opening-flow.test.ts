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

test("advancing to the final card marks gathering without an extra click", () => {
  const penultimate = { phase: "revealing" as const, index: 3, gathering: false };
  const finalReveal = advanceOpening(penultimate, 5);
  assert.deepEqual(finalReveal, { phase: "revealing", index: 4, gathering: true });
  assert.deepEqual(advanceOpening(finalReveal, 5), finalReveal);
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
