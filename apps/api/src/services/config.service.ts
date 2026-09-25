import { DEFAULT_DROP_RATES, DEFAULT_GAME_CONFIG, type PackDropRates, type PackGrade, type PackGradeRule, type RecycleRewardRule } from "@wikicard/shared";
import { prisma } from "../lib/prisma.js";
import { redis } from "../lib/redis.js";

const CONFIG_CACHE_KEY = "game:config:v2";
const DEFAULT_SERVER_CARD_SALE_DISCOUNT_PERCENT = 95;

export type RuntimeGameConfig = typeof DEFAULT_GAME_CONFIG & { dropRates: PackDropRates; serverCardSaleDiscountPercent: number };

export async function getRuntimeGameConfig(): Promise<RuntimeGameConfig> {
	const cached = await redis.get(CONFIG_CACHE_KEY).catch(() => null);
	if (cached) return JSON.parse(cached) as RuntimeGameConfig;

	const [configRows, rarityRows] = await Promise.all([prisma.gameConfig.findMany(), prisma.rarityConfig.findMany()]);
	const overrides = Object.fromEntries(configRows.map((row) => [row.key, row.value]));
	const dropRates = { ...DEFAULT_DROP_RATES };
	for (const row of rarityRows) dropRates[row.rarity] = row.dropRate;

	const customPackRules =
		overrides.packRulesByRole && typeof overrides.packRulesByRole === "object" && !Array.isArray(overrides.packRulesByRole)
			? (overrides.packRulesByRole as Partial<Record<PackGrade, PackGradeRule>>)
			: {};
	const packRulesByRole = Object.fromEntries(
		(Object.keys(DEFAULT_GAME_CONFIG.packRulesByRole) as PackGrade[]).map((role) => {
			const fallback = DEFAULT_GAME_CONFIG.packRulesByRole[role];
			const candidate = customPackRules[role];
			const maxPacks = Number(candidate?.maxPacks);
			const packEveryMinutes = Number(candidate?.packEveryMinutes);
			return [
				role,
				{
					maxPacks: Number.isFinite(maxPacks) && maxPacks > 0 ? Math.min(1000, Math.max(1, Math.floor(maxPacks))) : fallback.maxPacks,
					packEveryMinutes: Number.isFinite(packEveryMinutes) && packEveryMinutes > 0 ? Math.min(10080, Math.max(0.05, packEveryMinutes)) : fallback.packEveryMinutes,
				},
			];
		})
	) as Record<PackGrade, PackGradeRule>;

	const rawRecycleRewards =
		overrides.recycleRewards && typeof overrides.recycleRewards === "object" && !Array.isArray(overrides.recycleRewards)
			? (overrides.recycleRewards as Partial<RecycleRewardRule>)
			: {};
	const fallbackRecycleRewards = DEFAULT_GAME_CONFIG.recycleRewards;
	const parsedRecycleMin = Number(rawRecycleRewards.minCredits);
	const parsedRecycleMax = Number(rawRecycleRewards.maxCredits);
	const parsedRecycleDivisor = Number(rawRecycleRewards.statDivisor);
	const minCredits = Number.isFinite(parsedRecycleMin) ? Math.min(50, Math.max(1, Math.floor(parsedRecycleMin))) : fallbackRecycleRewards.minCredits;
	const maxCandidate = Number.isFinite(parsedRecycleMax) ? Math.min(100, Math.max(1, Math.floor(parsedRecycleMax))) : fallbackRecycleRewards.maxCredits;
	const recycleRewards: RecycleRewardRule = {
		minCredits,
		maxCredits: Math.max(minCredits, maxCandidate),
		statDivisor: Number.isFinite(parsedRecycleDivisor) ? Math.min(100_000, Math.max(250, Math.floor(parsedRecycleDivisor))) : fallbackRecycleRewards.statDivisor,
	};

	const config: RuntimeGameConfig = {
		...DEFAULT_GAME_CONFIG,
		...overrides,
		serverCardSaleEnabled: typeof overrides.serverCardSaleEnabled === "boolean" ? overrides.serverCardSaleEnabled : DEFAULT_GAME_CONFIG.serverCardSaleEnabled,
		serverCardSaleDiscountPercent:
			typeof overrides.serverCardSaleDiscountPercent === "number" &&
			Number.isInteger(overrides.serverCardSaleDiscountPercent) &&
			overrides.serverCardSaleDiscountPercent >= 0 &&
			overrides.serverCardSaleDiscountPercent <= 99
				? overrides.serverCardSaleDiscountPercent
				: DEFAULT_SERVER_CARD_SALE_DISCOUNT_PERCENT,
		packRulesByRole,
		recycleRewards,
		dropRates,
	} as RuntimeGameConfig;
	await redis.set(CONFIG_CACHE_KEY, JSON.stringify(config), "EX", 60).catch(() => undefined);
	return config;
}

export async function invalidateGameConfigCache(): Promise<void> {
	await redis.del(CONFIG_CACHE_KEY).catch(() => undefined);
}
