import { RARITY_RANK } from "./config.js";
import type { PackDropRates, Rarity } from "./types.js";

export interface RandomSource { next(): number }

export class SeededRandom implements RandomSource {
  private state: number;
  constructor(seed: number) { this.state = seed >>> 0 || 0x9e3779b9; }
  next(): number {
    let x = this.state;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    this.state = x >>> 0;
    return this.state / 0x1_0000_0000;
  }
}

export function validateDropRates(rates: PackDropRates): void {
  const total = Object.values(rates).reduce((sum, value) => sum + value, 0);
  if (Math.abs(total - 100) > 0.0001) throw new Error(`Drop rates must total 100, received ${total}`);
  if (Object.values(rates).some((v) => v < 0)) throw new Error("Drop rates cannot be negative");
}

export function drawRarity(rates: PackDropRates, rng: RandomSource): Rarity {
  validateDropRates(rates);
  const roll = rng.next() * 100;
  let cursor = 0;
  for (const rarity of Object.keys(rates) as Rarity[]) {
    cursor += rates[rarity];
    if (roll < cursor) return rarity;
  }
  return "MYTHIC";
}

export function applyPity(rarity: Rarity, packsWithoutHighRarity: number, threshold: number, minimum: Rarity): Rarity {
  if (packsWithoutHighRarity < threshold) return rarity;
  return RARITY_RANK[rarity] < RARITY_RANK[minimum] ? minimum : rarity;
}
