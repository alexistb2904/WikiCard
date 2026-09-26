import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const collectionUrl = new URL("../src/pages/CollectionPage.tsx", import.meta.url);
const marketUrl = new URL("../src/pages/MarketPage.tsx", import.meta.url);

test("collection selection exposes bulk recycle and conditional server sale actions", async () => {
	const source = await readFile(collectionUrl, "utf8");
	assert.match(source, /\/collection\/recycle\/bulk/);
	assert.match(source, /\/collection\/server-sale\/bulk/);
	assert.match(source, /serverSale\.data\?\.enabled/);
	assert.match(source, /Vendre au serveur/);
	assert.match(source, /Poubelle/);
	assert.match(source, /"idempotency-key": key/);
	assert.match(source, /definitionIds: bulkSelection/);
});

test("auction UI shows the latest bidder and keeps a bounded realtime bid history", async () => {
	const source = await readFile(marketUrl, "utf8");
	assert.match(source, /DERNIER ENCHÉRISSEUR/);
	assert.match(source, /Historique des enchérisseurs/);
	assert.match(source, /bids: \[update\.bid, \.\.\.auction\.bids/);
	assert.match(source, /slice\(0, 5\)/);
	assert.match(source, /selected\._count\.bids > selected\.bids\.length/);
});
