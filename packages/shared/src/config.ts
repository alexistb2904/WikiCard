import type { PackDropRates, Rarity } from "./types.ts";

export const DEFAULT_GAME_CONFIG = Object.freeze({
  packMax: 20,
  packsPerMinute: 2,
  cardsPerPack: 5,
  pityThreshold: 20,
  pityMinimumRarity: "ULTRA_RARE" as Rarity,
  auctionAntiSnipeWindowSeconds: 30,
  auctionAntiSnipeExtensionSeconds: 45,
  battleDeckSize: 5,
});

export const DEFAULT_DROP_RATES: PackDropRates = Object.freeze({
  BASIC: 45,
  COMMON: 28,
  ULTRA_COMMON: 14,
  RARE: 8,
  ULTRA_RARE: 3.5,
  LEGENDARY: 1.2,
  MYTHIC: 0.3,
});

export const RARITY_RANK: Record<Rarity, number> = {
  BASIC: 0,
  COMMON: 1,
  ULTRA_COMMON: 2,
  RARE: 3,
  ULTRA_RARE: 4,
  LEGENDARY: 5,
  MYTHIC: 6,
};
