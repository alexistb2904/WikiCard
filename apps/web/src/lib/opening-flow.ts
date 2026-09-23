import type { Rarity } from "./types.js";

export type OpeningPhase = "sealed" | "revealing" | "summary";
export type RevealClass = "standard" | "rare" | "epic" | "jackpot";

export interface OpeningState {
  phase: OpeningPhase;
  index: number;
  gathering: boolean;
}

export function initialOpeningState(): OpeningState {
  return { phase: "sealed", index: -1, gathering: false };
}

export function beginOpening(cardCount: number): OpeningState {
  if (cardCount <= 0) return { phase: "summary", index: -1, gathering: false };
  return { phase: "revealing", index: 0, gathering: cardCount === 1 };
}

export function advanceOpening(state: OpeningState, cardCount: number): OpeningState {
  if (state.phase !== "revealing" || state.gathering || cardCount <= 0) return state;
  if (state.index >= cardCount - 1) return { ...state, gathering: true };
  const index = state.index + 1;
  return { ...state, index, gathering: index >= cardCount - 1 };
}

export function completeGathering(state: OpeningState): OpeningState {
  if (!state.gathering) return state;
  return { phase: "summary", index: state.index, gathering: false };
}

export function revealClass(rarity: Rarity): RevealClass {
  if (rarity === "MYTHIC") return "jackpot";
  if (rarity === "ULTRA_RARE" || rarity === "LEGENDARY") return "epic";
  if (rarity === "RARE") return "rare";
  return "standard";
}
