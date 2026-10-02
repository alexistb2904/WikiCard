import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { redis } from "../lib/redis.js";
import { getRuntimeGameConfig } from "./config.service.js";

const rateSchema = z
	.object({
		BASIC: z.number().min(0).max(100),
		COMMON: z.number().min(0).max(100),
		ULTRA_COMMON: z.number().min(0).max(100),
		RARE: z.number().min(0).max(100),
		ULTRA_RARE: z.number().min(0).max(100),
		LEGENDARY: z.number().min(0).max(100),
		MYTHIC: z.number().min(0).max(100),
	})
	.refine((rates) => Math.abs(Object.values(rates).reduce((sum, value) => sum + value, 0) - 100) < 0.001, "La somme des probabilités doit être égale à 100.");

const packProductSchema = z
	.object({
		sku: z
			.string()
			.trim()
			.min(2)
			.max(64)
			.regex(/^[a-z0-9-]+$/),
		packKey: z
			.string()
			.trim()
			.min(2)
			.max(32)
			.regex(/^[A-Z0-9_]+$/),
		name: z.string().trim().min(2).max(80),
		description: z.string().trim().min(2).max(240),
		price: z.number().int().min(1).max(1_000_000_000),
		purchaseLimit24h: z.number().int().min(1).max(10_000),
		maxPerPurchase: z.number().int().min(1).max(100),
		cardsPerPack: z.number().int().min(1).max(20),
		dropRates: rateSchema,
		enabled: z.boolean(),
		featured: z.boolean().default(false),
	})
	.refine((product) => product.packKey !== "STANDARD", "STANDARD est réservé au pack régénéré gratuitement.")
	.refine((product) => product.maxPerPurchase <= product.purchaseLimit24h, "Le maximum par achat ne peut pas dépasser la limite sur 24 h.");

const consumableProductSchema = z.object({
	sku: z
		.string()
		.trim()
		.min(2)
		.max(64)
		.regex(/^[a-z0-9-]+$/),
	key: z
		.string()
		.trim()
		.min(2)
		.max(64)
		.regex(/^[A-Z0-9_]+$/),
	name: z.string().trim().min(2).max(80),
	description: z.string().trim().min(2).max(240),
	price: z.number().int().min(1).max(1_000_000_000),
	effect: z.literal("REFILL_STANDARD_PACKS"),
	enabled: z.boolean(),
});

const upgradeProductSchema = z
	.object({
		sku: z
			.string()
			.trim()
			.min(2)
			.max(64)
			.regex(/^[a-z0-9-]+$/),
		key: z
			.string()
			.trim()
			.min(2)
			.max(64)
			.regex(/^[A-Z0-9_]+$/),
		name: z.string().trim().min(2).max(80),
		description: z.string().trim().min(2).max(240),
		effect: z.enum(["PACK_STORAGE_ADD", "PACK_REGEN_PERCENT"]),
		enabled: z.boolean(),
		levels: z
			.array(
				z.object({
					price: z.number().int().min(1).max(1_000_000_000),
					value: z.number().min(0).max(1000),
				})
			)
			.min(1)
			.max(20),
	})
	.superRefine((product, ctx) => {
		for (let index = 1; index < product.levels.length; index += 1) {
			if (product.levels[index]!.value < product.levels[index - 1]!.value) {
				ctx.addIssue({ code: "custom", path: ["levels", index, "value"], message: "La puissance d’un niveau ne peut pas diminuer." });
			}
		}
	});

export const shopCatalogSchema = z
	.object({
		version: z.number().int().min(1).max(1000),
		packs: z.array(packProductSchema).max(20),
		upgrades: z.array(upgradeProductSchema).max(20),
		consumables: z.array(consumableProductSchema).max(20).default([]),
	})
	.superRefine((catalog, ctx) => {
		const skus = [...catalog.packs.map((item) => item.sku), ...catalog.upgrades.map((item) => item.sku), ...catalog.consumables.map((item) => item.sku)];
		if (new Set(skus).size !== skus.length) ctx.addIssue({ code: "custom", message: "Chaque SKU doit être unique." });
		const packKeys = catalog.packs.map((item) => item.packKey);
		if (new Set(packKeys).size !== packKeys.length) ctx.addIssue({ code: "custom", message: "Chaque packKey doit être unique." });
		const upgradeKeys = catalog.upgrades.map((item) => item.key);
		if (new Set(upgradeKeys).size !== upgradeKeys.length) ctx.addIssue({ code: "custom", message: "Chaque clé d’amélioration doit être unique." });
	});

export type ShopCatalog = z.infer<typeof shopCatalogSchema>;
export type ShopPackProduct = ShopCatalog["packs"][number];

const DEFAULT_STANDARD_REFILL = {
	sku: "standard-pack-refill",
	key: "STANDARD_PACK_REFILL",
	name: "Recharge de réserve",
	description: "Remplit instantanément tes packs standards jusqu’à ta capacité actuelle.",
	price: 250_000,
	effect: "REFILL_STANDARD_PACKS" as const,
	enabled: true,
};

export const DEFAULT_SHOP_CATALOG: ShopCatalog = {
	version: 4,
	packs: [
		{
			sku: "pack-chanceux",
			packKey: "LUCKY",
			name: "Pack chanceux",
			description: "Un tirage plus généreux en cartes rares.",
			price: 10_000,
			purchaseLimit24h: 5,
			maxPerPurchase: 5,
			cardsPerPack: 5,
			dropRates: { BASIC: 30, COMMON: 28, ULTRA_COMMON: 23, RARE: 13, ULTRA_RARE: 4.5, LEGENDARY: 1.3, MYTHIC: 0.2 },
			enabled: true,
			featured: true,
		},
		{
			sku: "pack-elite",
			packKey: "ELITE",
			name: "Pack élite",
			description: "Un pack plus coûteux pensé pour viser le haut du catalogue.",
			price: 15_000,
			purchaseLimit24h: 2,
			maxPerPurchase: 2,
			cardsPerPack: 5,
			dropRates: { BASIC: 12, COMMON: 23, ULTRA_COMMON: 28, RARE: 23, ULTRA_RARE: 10, LEGENDARY: 3.5, MYTHIC: 0.5 },
			enabled: true,
			featured: false,
		},
	],
	upgrades: [
		{
			sku: "reserve-packs",
			key: "PACK_STORAGE",
			name: "Réserve étendue",
			description: "Augmente définitivement le nombre de packs standards pouvant se régénérer.",
			effect: "PACK_STORAGE_ADD",
			enabled: true,
			levels: [
				{ price: 18_000, value: 5 },
				{ price: 32_000, value: 10 },
				{ price: 52_000, value: 15 },
				{ price: 78_000, value: 20 },
				{ price: 110_000, value: 30 },
			],
		},
		{
			sku: "regen-packs",
			key: "PACK_REGEN",
			name: "Régénération accélérée",
			description: "Réduit définitivement le temps nécessaire à la génération des packs standards.",
			effect: "PACK_REGEN_PERCENT",
			enabled: true,
			levels: [
				{ price: 24_000, value: 8 },
				{ price: 45_000, value: 15 },
				{ price: 76_000, value: 22 },
				{ price: 120_000, value: 30 },
			],
		},
	],
	consumables: [DEFAULT_STANDARD_REFILL],
};

// Existing installations may still have the original catalog saved in GameConfig.
// Reprice only unchanged reference amounts; preserve prices an admin has edited.
export function repriceLegacyShopCatalog(catalog: ShopCatalog): ShopCatalog {
	let next = catalog;
	if (catalog.version === 1 || catalog.version === 2) {
		const oldPacks: Record<string, number> = catalog.version === 1 ? { "pack-chanceux": 120, "pack-elite": 300 } : { "pack-chanceux": 1200, "pack-elite": 3000 };
		const newPacks: Record<string, number> = { "pack-chanceux": 10_000, "pack-elite": 15_000 };
		const previousUpgradeScale = catalog.version === 1 ? 1 : 10;
		const oldUpgrades: Record<string, number[]> = {
			"reserve-packs": [180, 320, 520, 780, 1100],
			"regen-packs": [240, 450, 760, 1200],
		};
		next = {
			...catalog,
			version: 3,
			packs: catalog.packs.map((pack) => ({ ...pack, price: pack.price === oldPacks[pack.sku] ? newPacks[pack.sku]! : pack.price })),
			upgrades: catalog.upgrades.map((upgrade) => ({
				...upgrade,
				levels: upgrade.levels.map((level, index) => ({
					...level,
					price: level.price === (oldUpgrades[upgrade.sku]?.[index] ?? -1) * previousUpgradeScale ? oldUpgrades[upgrade.sku]![index]! * 100 : level.price,
				})),
			})),
		};
	}
	if (next.version <= 3) {
		return {
			...next,
			version: 4,
			consumables: next.consumables.some((item) => item.sku === DEFAULT_STANDARD_REFILL.sku) ? next.consumables : [...next.consumables, DEFAULT_STANDARD_REFILL],
		};
	}
	return next;
}

const CACHE_KEY = "shop:catalog:v1";

export async function getShopCatalog(): Promise<ShopCatalog> {
	const cached = await redis.get(CACHE_KEY).catch(() => null);
	if (cached) {
		try {
			const parsed = shopCatalogSchema.safeParse(JSON.parse(cached));
			if (parsed.success) return repriceLegacyShopCatalog(parsed.data);
		} catch {
			// Ignore malformed cache payloads and rebuild from PostgreSQL below.
		}
		await redis.del(CACHE_KEY).catch(() => undefined);
	}
	const row = await prisma.gameConfig.findUnique({ where: { key: "shopCatalog" } });
	const parsed = shopCatalogSchema.safeParse(row?.value);
	const catalog = parsed.success ? repriceLegacyShopCatalog(parsed.data) : DEFAULT_SHOP_CATALOG;
	await redis.set(CACHE_KEY, JSON.stringify(catalog), "EX", 60).catch(() => undefined);
	return catalog;
}

export async function invalidateShopCatalogCache(): Promise<void> {
	await redis.del(CACHE_KEY).catch(() => undefined);
}

function effectiveStandardPackRule(
	base: { maxPacks: number; packEveryMinutes: number },
	effects: { storageBonus: number; regenReductionPercent: number }
) {
	return {
		maxPacks: Math.min(2000, base.maxPacks + effects.storageBonus),
		packEveryMinutes: Math.max(0.05, base.packEveryMinutes * (1 - effects.regenReductionPercent / 100)),
	};
}

function currentStandardPackCount(packCount: number, lastPackGenerationAt: Date, now: Date, maxPacks: number, packEveryMinutes: number) {
	if (packCount >= maxPacks) return maxPacks;
	const intervalMs = packEveryMinutes * 60_000;
	const elapsed = Math.max(0, now.getTime() - lastPackGenerationAt.getTime());
	return Math.min(maxPacks, packCount + Math.floor(elapsed / intervalMs));
}

export function computeShopEffects(catalog: ShopCatalog, upgrades: Array<{ key: string; level: number }>) {
	let storageBonus = 0;
	let regenReductionPercent = 0;
	for (const owned of upgrades) {
		const product = catalog.upgrades.find((item) => item.key === owned.key);
		if (!product || owned.level <= 0) continue;
		const level = product.levels[Math.min(product.levels.length, owned.level) - 1];
		if (!level) continue;
		if (product.effect === "PACK_STORAGE_ADD") storageBonus += Math.max(0, Math.floor(level.value));
		if (product.effect === "PACK_REGEN_PERCENT") regenReductionPercent += Math.max(0, level.value);
	}
	return {
		storageBonus: Math.min(1000, storageBonus),
		regenReductionPercent: Math.min(80, regenReductionPercent),
	};
}

export async function getShopState(userId: string) {
	const since24h = new Date(Date.now() - 86_400_000);
	const [catalog, config, user, wallet, inventory, upgrades, recentPurchases] = await Promise.all([
		getShopCatalog(),
		getRuntimeGameConfig(),
		prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { role: true, packCount: true, lastPackGenerationAt: true } }),
		prisma.wallet.findUnique({ where: { userId }, select: { balance: true } }),
		prisma.userPackInventory.findMany({ where: { userId } }),
		prisma.userShopUpgrade.findMany({ where: { userId } }),
		prisma.shopPurchase.groupBy({
			by: ["sku"],
			where: { userId, createdAt: { gte: since24h } },
			_sum: { quantity: true },
		}),
	]);
	const inventoryByKey = Object.fromEntries(inventory.map((item) => [item.packKey, item.quantity]));
	const upgradeByKey = Object.fromEntries(upgrades.map((item) => [item.key, item.level]));
	const boughtBySku = Object.fromEntries(recentPurchases.map((item) => [item.sku, item._sum.quantity ?? 0]));
	const effects = computeShopEffects(catalog, upgrades);
	const standardRule = effectiveStandardPackRule(config.packRulesByRole[user.role], effects);
	const currentStandardPacks = currentStandardPackCount(user.packCount, user.lastPackGenerationAt, new Date(), standardRule.maxPacks, standardRule.packEveryMinutes);
	return {
		balance: wallet?.balance ?? 0n,
		effects,
		packs: catalog.packs
			.filter((item) => item.enabled)
			.map((item) => ({
				...item,
				owned: inventoryByKey[item.packKey] ?? 0,
				purchased24h: boughtBySku[item.sku] ?? 0,
				remaining24h: Math.max(0, item.purchaseLimit24h - (boughtBySku[item.sku] ?? 0)),
			})),
		consumables: catalog.consumables
			.filter((item) => item.enabled)
			.map((item) => ({
				...item,
				currentPacks: currentStandardPacks,
				capacity: standardRule.maxPacks,
				missingPacks: Math.max(0, standardRule.maxPacks - currentStandardPacks),
				available: currentStandardPacks < standardRule.maxPacks,
			})),
		upgrades: catalog.upgrades
			.filter((item) => item.enabled)
			.map((item) => {
				const level = upgradeByKey[item.key] ?? 0;
				const next = item.levels[level] ?? null;
				return {
					...item,
					level,
					maxLevel: item.levels.length,
					currentValue: level > 0 ? (item.levels[level - 1]?.value ?? 0) : 0,
					nextLevel: next ? { level: level + 1, price: next.price, value: next.value } : null,
				};
			}),
	};
}

export async function purchaseShopItem(input: { userId: string; sku: string; quantity: number; idempotencyKey: string }) {
	const [catalog, config] = await Promise.all([getShopCatalog(), getRuntimeGameConfig()]);
	const pack = catalog.packs.find((item) => item.sku === input.sku);
	const upgrade = catalog.upgrades.find((item) => item.sku === input.sku);
	const consumable = catalog.consumables.find((item) => item.sku === input.sku);
	const product = pack ?? upgrade ?? consumable;
	if (!product || !product.enabled) throw Object.assign(new Error("Article indisponible"), { statusCode: 404 });
	if (!Number.isInteger(input.quantity) || input.quantity < 1) throw Object.assign(new Error("Quantité invalide"), { statusCode: 400 });

	await prisma.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${input.userId}::uuid FOR UPDATE`;
		const replay = await tx.shopPurchase.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
		if (replay) {
			if (replay.userId !== input.userId || replay.sku !== input.sku || replay.quantity !== input.quantity) {
				throw Object.assign(new Error("Idempotency key already used"), { statusCode: 409 });
			}
			return;
		}

		await tx.wallet.upsert({ where: { userId: input.userId }, create: { userId: input.userId }, update: {} });
		await tx.$queryRaw`SELECT id FROM "Wallet" WHERE "userId" = ${input.userId}::uuid FOR UPDATE`;
		const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId: input.userId } });

		let unitPrice: bigint;
		let totalPrice: bigint;
		let metadata: Record<string, string | number | boolean>;
		let refillCapacity: number | null = null;
		let refillTimestamp: Date | null = null;

		if (pack) {
			if (input.quantity > pack.maxPerPurchase) throw Object.assign(new Error(`Maximum ${pack.maxPerPurchase} par achat`), { statusCode: 409 });
			const since24h = new Date(Date.now() - 86_400_000);
			const recent = await tx.shopPurchase.aggregate({
				where: { userId: input.userId, sku: pack.sku, createdAt: { gte: since24h } },
				_sum: { quantity: true },
			});
			const alreadyBought = recent._sum.quantity ?? 0;
			if (alreadyBought + input.quantity > pack.purchaseLimit24h) {
				throw Object.assign(new Error(`Limite de ${pack.purchaseLimit24h} achats sur 24 h atteinte`), { statusCode: 409 });
			}
			unitPrice = BigInt(pack.price);
			totalPrice = unitPrice * BigInt(input.quantity);
			metadata = { packKey: pack.packKey, cardsPerPack: pack.cardsPerPack };
		} else if (upgrade) {
			if (input.quantity !== 1) throw Object.assign(new Error("Les améliorations s’achètent niveau par niveau"), { statusCode: 409 });
			const owned = await tx.userShopUpgrade.findUnique({ where: { userId_key: { userId: input.userId, key: upgrade.key } } });
			const currentLevel = owned?.level ?? 0;
			const next = upgrade.levels[currentLevel];
			if (!next) throw Object.assign(new Error("Amélioration déjà au niveau maximum"), { statusCode: 409 });
			unitPrice = BigInt(next.price);
			totalPrice = unitPrice;
			metadata = { upgradeKey: upgrade.key, level: currentLevel + 1, effect: upgrade.effect, value: next.value };
		} else {
			if (input.quantity !== 1) throw Object.assign(new Error("Ce service s’achète à l’unité"), { statusCode: 409 });
			const user = await tx.user.findUniqueOrThrow({
				where: { id: input.userId },
				select: { role: true, packCount: true, lastPackGenerationAt: true },
			});
			const ownedUpgrades = await tx.userShopUpgrade.findMany({ where: { userId: input.userId }, select: { key: true, level: true } });
			const effects = computeShopEffects(catalog, ownedUpgrades);
			const rule = effectiveStandardPackRule(config.packRulesByRole[user.role], effects);
			const now = new Date();
			const currentPacks = currentStandardPackCount(user.packCount, user.lastPackGenerationAt, now, rule.maxPacks, rule.packEveryMinutes);
			if (currentPacks >= rule.maxPacks) throw Object.assign(new Error("Réserve de packs standards déjà pleine"), { statusCode: 409 });
			refillCapacity = rule.maxPacks;
			refillTimestamp = now;
			unitPrice = BigInt(consumable!.price);
			totalPrice = unitPrice;
			metadata = {
				consumableKey: consumable!.key,
				effect: consumable!.effect,
				packsBefore: currentPacks,
				packsAfter: rule.maxPacks,
				packsGranted: rule.maxPacks - currentPacks,
				capacity: rule.maxPacks,
			};
		}

		if (wallet.balance < totalPrice) throw Object.assign(new Error("Crédits insuffisants"), { statusCode: 409 });

		const purchase = await tx.shopPurchase.create({
			data: {
				userId: input.userId,
				sku: input.sku,
				productType: pack ? "PACK" : upgrade ? "UPGRADE" : "CONSUMABLE",
				quantity: input.quantity,
				unitPrice,
				totalPrice,
				idempotencyKey: input.idempotencyKey,
				metadata,
			},
		});
		const balanceAfter = wallet.balance - totalPrice;
		await tx.wallet.update({ where: { id: wallet.id }, data: { balance: balanceAfter, version: { increment: 1 } } });
		await tx.walletTransaction.create({
			data: {
				walletId: wallet.id,
				amount: -totalPrice,
				balanceBefore: wallet.balance,
				balanceAfter,
				type: "SHOP_PURCHASE",
				originType: "SHOP",
				originId: purchase.id,
				idempotencyKey: `shop-wallet:${input.idempotencyKey}`,
				metadata: { sku: input.sku, quantity: input.quantity },
			},
		});

		if (pack) {
			await tx.userPackInventory.upsert({
				where: { userId_packKey: { userId: input.userId, packKey: pack.packKey } },
				create: { userId: input.userId, packKey: pack.packKey, quantity: input.quantity },
				update: { quantity: { increment: input.quantity } },
			});
		} else if (upgrade) {
			await tx.userShopUpgrade.upsert({
				where: { userId_key: { userId: input.userId, key: upgrade.key } },
				create: { userId: input.userId, key: upgrade.key, level: 1 },
				update: { level: { increment: 1 } },
			});
		} else {
			await tx.user.update({
				where: { id: input.userId },
				data: { packCount: refillCapacity!, lastPackGenerationAt: refillTimestamp! },
			});
		}
	});

	return getShopState(input.userId);
}
