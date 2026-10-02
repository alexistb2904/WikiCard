import { DEFAULT_DROP_RATES, DEFAULT_GAME_CONFIG, type PackDropRates, type PackGrade, type PackGradeRule, type RecycleRewardRule } from "@wikicard/shared";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { redis } from "../lib/redis.js";

const CONFIG_CACHE_KEY = "game:config:v3";
const DEFAULT_SERVER_CARD_SALE_DISCOUNT_PERCENT = 95;
const raritySchema = z.enum(["BASIC", "COMMON", "ULTRA_COMMON", "RARE", "ULTRA_RARE", "LEGENDARY", "MYTHIC"]);
const packGradeRuleSchema = z
	.object({
		maxPacks: z.number().int().min(1).max(1000),
		packEveryMinutes: z.number().min(0.05).max(10080),
	})
	.strict();
const packRulesByRoleSchema = z
	.object({
		USER: packGradeRuleSchema,
		VIP: packGradeRuleSchema,
		ADMIN: packGradeRuleSchema,
	})
	.strict();
const recycleRewardsSchema = z
	.object({
		minCredits: z.number().int().min(1).max(50),
		maxCredits: z.number().int().min(1).max(100),
		statDivisor: z.number().int().min(250).max(100_000),
	})
	.strict()
	.refine((value) => value.maxCredits >= value.minCredits, {
		message: "Le plafond de recyclage doit être supérieur ou égal au minimum.",
		path: ["maxCredits"],
	});

const EDITABLE_GAME_CONFIG_SCHEMAS = {
	packRulesByRole: packRulesByRoleSchema,
	cardsPerPack: z.number().int().min(1).max(20),
	pityThreshold: z.number().int().min(1).max(10_000),
	pityMinimumRarity: raritySchema,
	auctionAntiSnipeWindowSeconds: z.number().int().min(0).max(3600),
	auctionAntiSnipeExtensionSeconds: z.number().int().min(0).max(3600),
	serverCardSaleEnabled: z.boolean(),
	serverCardSaleDiscountPercent: z.number().int().min(0).max(99),
	recycleRewards: recycleRewardsSchema,
} as const;

export const EDITABLE_GAME_CONFIG_KEYS = Object.freeze(Object.keys(EDITABLE_GAME_CONFIG_SCHEMAS) as Array<keyof typeof EDITABLE_GAME_CONFIG_SCHEMAS>);

type RuntimeMutableConfigKeys =
	| "cardsPerPack"
	| "pityThreshold"
	| "auctionAntiSnipeWindowSeconds"
	| "auctionAntiSnipeExtensionSeconds"
	| "serverCardSaleEnabled"
	| "serverCardSaleDiscountPercent";

export type RuntimeGameConfig = Omit<typeof DEFAULT_GAME_CONFIG, RuntimeMutableConfigKeys> & {
	cardsPerPack: number;
	pityThreshold: number;
	auctionAntiSnipeWindowSeconds: number;
	auctionAntiSnipeExtensionSeconds: number;
	serverCardSaleEnabled: boolean;
	serverCardSaleDiscountPercent: number;
	dropRates: PackDropRates;
};

export function parseEditableGameConfigValue(key: string, value: unknown): unknown {
	const schema = EDITABLE_GAME_CONFIG_SCHEMAS[key as keyof typeof EDITABLE_GAME_CONFIG_SCHEMAS];
	if (!schema) throw Object.assign(new Error(`Unsupported game configuration key: ${key}`), { statusCode: 400 });
	return schema.parse(value);
}

function safeParseOr<T>(schema: z.ZodType<T>, value: unknown, fallback: T): T {
	const parsed = schema.safeParse(value);
	return parsed.success ? parsed.data : fallback;
}

export async function getRuntimeGameConfig(): Promise<RuntimeGameConfig> {
	const cached = await redis.get(CONFIG_CACHE_KEY).catch(() => null);
	if (cached) {
		try {
			return JSON.parse(cached) as RuntimeGameConfig;
		} catch {
			await redis.del(CONFIG_CACHE_KEY).catch(() => undefined);
		}
	}

	const [configRows, rarityRows] = await Promise.all([prisma.gameConfig.findMany(), prisma.rarityConfig.findMany()]);
	const overrides = Object.fromEntries(configRows.map((row) => [row.key, row.value])) as Record<string, unknown>;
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
		cardsPerPack: safeParseOr(EDITABLE_GAME_CONFIG_SCHEMAS.cardsPerPack, overrides.cardsPerPack, DEFAULT_GAME_CONFIG.cardsPerPack),
		pityThreshold: safeParseOr(EDITABLE_GAME_CONFIG_SCHEMAS.pityThreshold, overrides.pityThreshold, DEFAULT_GAME_CONFIG.pityThreshold),
		pityMinimumRarity: safeParseOr(EDITABLE_GAME_CONFIG_SCHEMAS.pityMinimumRarity, overrides.pityMinimumRarity, DEFAULT_GAME_CONFIG.pityMinimumRarity),
		auctionAntiSnipeWindowSeconds: safeParseOr(
			EDITABLE_GAME_CONFIG_SCHEMAS.auctionAntiSnipeWindowSeconds,
			overrides.auctionAntiSnipeWindowSeconds,
			DEFAULT_GAME_CONFIG.auctionAntiSnipeWindowSeconds
		),
		auctionAntiSnipeExtensionSeconds: safeParseOr(
			EDITABLE_GAME_CONFIG_SCHEMAS.auctionAntiSnipeExtensionSeconds,
			overrides.auctionAntiSnipeExtensionSeconds,
			DEFAULT_GAME_CONFIG.auctionAntiSnipeExtensionSeconds
		),
		battleDeckSize: DEFAULT_GAME_CONFIG.battleDeckSize,
		serverCardSaleEnabled: safeParseOr(
			EDITABLE_GAME_CONFIG_SCHEMAS.serverCardSaleEnabled,
			overrides.serverCardSaleEnabled,
			DEFAULT_GAME_CONFIG.serverCardSaleEnabled
		),
		serverCardSaleDiscountPercent: safeParseOr(
			EDITABLE_GAME_CONFIG_SCHEMAS.serverCardSaleDiscountPercent,
			overrides.serverCardSaleDiscountPercent,
			DEFAULT_SERVER_CARD_SALE_DISCOUNT_PERCENT
		),
		packRulesByRole,
		recycleRewards,
		dropRates,
	};
	await redis.set(CONFIG_CACHE_KEY, JSON.stringify(config), "EX", 60).catch(() => undefined);
	return config;
}

export async function invalidateGameConfigCache(): Promise<void> {
	await redis.del(CONFIG_CACHE_KEY).catch(() => undefined);
}
