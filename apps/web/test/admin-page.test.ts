import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("administration navigation has no editable quest section", async () => {
	const source = await readFile(new URL("../src/pages/AdminPage.tsx", import.meta.url), "utf8");
	assert.doesNotMatch(source, /\["quests", "Quêtes"/);
	assert.doesNotMatch(source, /admin\/quests/);
});


test("Wikipedia administration exposes global worker pause and resume controls", async () => {
	const source = await readFile(new URL("../src/pages/AdminPage.tsx", import.meta.url), "utf8");
	assert.match(source, /ARRÊTER TOUS LES WORKERS/);
	assert.match(source, /RELANCER LES WORKERS/);
	assert.match(source, /\/admin\/wikipedia\/workers\/pause/);
	assert.match(source, /\/admin\/wikipedia\/workers\/resume/);
	assert.match(source, /data\.workers\?\.active/);
});


test("game settings expose supported defaults and save server sale atomically", async () => {
	const source = await readFile(new URL("../src/pages/AdminPage.tsx", import.meta.url), "utf8");
	for (const key of ["cardsPerPack", "pityThreshold", "pityMinimumRarity", "auctionAntiSnipeWindowSeconds", "auctionAntiSnipeExtensionSeconds"]) {
		assert.match(source, new RegExp(key));
	}
	assert.match(source, /value: data\.effectiveGame\?\.\[key\]/);
	assert.match(source, /\/admin\/settings\/server-card-sale/);
	assert.match(source, /serverSaleDiscountPercent \?\? 95/);
	assert.doesNotMatch(source, /serverCardSale"\) \{[\s\S]*?Promise\.all/);
});
