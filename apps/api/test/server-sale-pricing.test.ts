import assert from "node:assert/strict";
import test from "node:test";
import { serverSalePayout } from "../src/services/card-server-sale.service.js";
import { DEFAULT_SHOP_CATALOG, repriceLegacyShopCatalog } from "../src/services/shop.service.js";

test("server sale pays 20 percent by default after an 80 percent discount", () => {
	assert.equal(serverSalePayout(100n), 20n);
	assert.equal(serverSalePayout(101n), 20n);
	assert.equal(serverSalePayout(4n), 1n);
	assert.equal(serverSalePayout(0n), 1n);
});

test("server sale discount is configurable", () => {
	assert.equal(serverSalePayout(1000n, 80), 200n);
	assert.equal(serverSalePayout(1000n, 95), 50n);
	assert.equal(serverSalePayout(1000n, 99), 10n);
});

test("legacy reference shop prices rise without replacing admin custom prices", () => {
	const catalog = structuredClone(DEFAULT_SHOP_CATALOG);
	catalog.version = 1;
	catalog.packs[0]!.price = 120;
	catalog.packs[1]!.price = 300;
	for (const upgrade of catalog.upgrades) for (const level of upgrade.levels) level.price /= 100;
	catalog.packs[1]!.price = 777;
	catalog.upgrades[0]!.levels[1]!.price = 333;

	const updated = repriceLegacyShopCatalog(catalog);
	assert.equal(updated.version, 4);
	assert.equal(updated.packs[0]!.price, 10_000);
	assert.equal(updated.packs[1]!.price, 777);
	assert.equal(updated.upgrades[0]!.levels[0]!.price, 18_000);
	assert.equal(updated.upgrades[0]!.levels[1]!.price, 333);
	assert.deepEqual(repriceLegacyShopCatalog(updated), updated);
	const previousRelease = structuredClone(catalog);
	previousRelease.version = 2;
	previousRelease.packs[0]!.price = 1200;
	previousRelease.packs[1]!.price = 3000;
	for (const upgrade of previousRelease.upgrades) for (const level of upgrade.levels) level.price *= 10;
	assert.equal(repriceLegacyShopCatalog(previousRelease).packs[0]!.price, 10_000);
	assert.equal(repriceLegacyShopCatalog(previousRelease).upgrades[0]!.levels[0]!.price, 18_000);
});
