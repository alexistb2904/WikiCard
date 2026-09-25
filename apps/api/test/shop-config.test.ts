import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_SHOP_CATALOG, computeShopEffects, shopCatalogSchema } from "../src/services/shop.service.js";

test("default shop catalog is valid and every pack has 100 percent drop rates", () => {
	const parsed = shopCatalogSchema.parse(DEFAULT_SHOP_CATALOG);
	for (const pack of parsed.packs) {
		const total = Object.values(pack.dropRates).reduce((sum, value) => sum + value, 0);
		assert.ok(Math.abs(total - 100) < 0.001);
	}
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
