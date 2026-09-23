import { DEFAULT_DROP_RATES, DEFAULT_GAME_CONFIG, type PackDropRates } from "@wikicard/shared";
import { prisma } from "../lib/prisma.js";
import { redis } from "../lib/redis.js";

const CONFIG_CACHE_KEY = "game:config:v1";

export type RuntimeGameConfig = typeof DEFAULT_GAME_CONFIG & { dropRates: PackDropRates };

export async function getRuntimeGameConfig(): Promise<RuntimeGameConfig> {
  const cached = await redis.get(CONFIG_CACHE_KEY).catch(() => null);
  if (cached) return JSON.parse(cached) as RuntimeGameConfig;

  const [configRows, rarityRows] = await Promise.all([
    prisma.gameConfig.findMany(),
    prisma.rarityConfig.findMany(),
  ]);
  const overrides = Object.fromEntries(configRows.map((row) => [row.key, row.value]));
  const dropRates = { ...DEFAULT_DROP_RATES };
  for (const row of rarityRows) dropRates[row.rarity] = row.dropRate;

  const config: RuntimeGameConfig = {
    ...DEFAULT_GAME_CONFIG,
    ...overrides,
    dropRates,
  } as RuntimeGameConfig;
  await redis.set(CONFIG_CACHE_KEY, JSON.stringify(config), "EX", 60).catch(() => undefined);
  return config;
}

export async function invalidateGameConfigCache(): Promise<void> {
  await redis.del(CONFIG_CACHE_KEY).catch(() => undefined);
}
