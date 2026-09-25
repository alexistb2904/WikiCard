import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { prisma } from "../src/lib/prisma.js";
import { DEFAULT_SHOP_CATALOG, computeShopEffects, getShopCatalog, purchaseShopItem, repriceLegacyShopCatalog, shopCatalogSchema } from "../src/services/shop.service.js";

test("default shop catalog is valid and every pack has 100 percent drop rates", () => {
	const parsed = shopCatalogSchema.parse(DEFAULT_SHOP_CATALOG);
	for (const pack of parsed.packs) {
		const total = Object.values(pack.dropRates).reduce((sum, value) => sum + value, 0);
		assert.ok(Math.abs(total - 100) < 0.001);
	}
	const refill = parsed.consumables.find((item) => item.sku === "standard-pack-refill");
	assert.ok(refill);
	assert.equal(refill.price, 250_000);
	assert.equal(refill.effect, "REFILL_STANDARD_PACKS");
});

test("legacy v3 shop catalog receives the refill service", () => {
	const legacy = structuredClone(DEFAULT_SHOP_CATALOG) as any;
	legacy.version = 3;
	delete legacy.consumables;
	const parsed = shopCatalogSchema.parse(legacy);
	const migrated = repriceLegacyShopCatalog(parsed);
	assert.equal(migrated.version, 4);
	assert.equal(migrated.consumables.find((item) => item.sku === "standard-pack-refill")?.price, 250_000);
});

test("shop upgrades use the configured cumulative level value", () => {
	const effects = computeShopEffects(DEFAULT_SHOP_CATALOG, [
		{ key: "PACK_STORAGE", level: 2 },
		{ key: "PACK_REGEN", level: 3 },
	]);
	assert.equal(effects.storageBonus, 10);
	assert.equal(effects.regenReductionPercent, 22);
});

test("catalog rejects invalid drop-rate totals", () => {
	const broken = structuredClone(DEFAULT_SHOP_CATALOG);
	broken.packs[0]!.dropRates.RARE += 1;
	assert.equal(shopCatalogSchema.safeParse(broken).success, false);
});


test("shop purchase is idempotent and debits the wallet once", async () => {
	const suffix = randomUUID().slice(0, 8);
	const user = await prisma.user.create({
		data: {
			email: "shop-" + suffix + "@example.com",
			username: "shop_" + suffix,
			passwordHash: "test",
			wallet: { create: { balance: 1_000_000n } },
		},
	});
	try {
		const catalog = await getShopCatalog();
		const pack = catalog.packs.find((item) => item.enabled);
		assert.ok(pack, "the shop needs at least one enabled pack for this test");
		const key = randomUUID();

		await purchaseShopItem({ userId: user.id, sku: pack.sku, quantity: 1, idempotencyKey: key });
		await purchaseShopItem({ userId: user.id, sku: pack.sku, quantity: 1, idempotencyKey: key });

		const [wallet, purchases, inventory] = await Promise.all([
			prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } }),
			prisma.shopPurchase.findMany({ where: { userId: user.id, idempotencyKey: key } }),
			prisma.userPackInventory.findUniqueOrThrow({ where: { userId_packKey: { userId: user.id, packKey: pack.packKey } } }),
		]);
		assert.equal(purchases.length, 1);
		assert.equal(wallet.balance, 1_000_000n - BigInt(pack.price));
		assert.equal(inventory.quantity, 1);
	} finally {
		await prisma.user.delete({ where: { id: user.id } });
	}
});


test("standard pack refill is idempotent, fills capacity, and cannot be wasted on a full reserve", async () => {
	const suffix = randomUUID().slice(0, 8);
	const user = await prisma.user.create({
		data: {
			email: "refill-" + suffix + "@example.com",
			username: "refill_" + suffix,
			passwordHash: "test",
			packCount: 0,
			lastPackGenerationAt: new Date(),
			wallet: { create: { balance: 1_000_000n } },
		},
	});
	try {
		const catalog = await getShopCatalog();
		const refill = catalog.consumables.find((item) => item.sku === "standard-pack-refill");
		assert.ok(refill, "the shop needs the standard refill service");
		const key = randomUUID();

		await purchaseShopItem({ userId: user.id, sku: refill.sku, quantity: 1, idempotencyKey: key });
		await purchaseShopItem({ userId: user.id, sku: refill.sku, quantity: 1, idempotencyKey: key });

		const [wallet, updatedUser, purchases] = await Promise.all([
			prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } }),
			prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { packCount: true } }),
			prisma.shopPurchase.findMany({ where: { userId: user.id, idempotencyKey: key } }),
		]);
		assert.equal(purchases.length, 1);
		assert.equal(wallet.balance, 1_000_000n - BigInt(refill.price));
		assert.ok(updatedUser.packCount > 0);

		await assert.rejects(
			purchaseShopItem({ userId: user.id, sku: refill.sku, quantity: 1, idempotencyKey: randomUUID() }),
			/Réserve de packs standards déjà pleine/
		);
	} finally {
		await prisma.user.delete({ where: { id: user.id } });
	}
});
