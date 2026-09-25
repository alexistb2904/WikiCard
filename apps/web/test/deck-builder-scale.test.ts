import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const lobbyUrl = new URL("../src/pages/BattlePage.tsx", import.meta.url);
const cssUrl = new URL("../src/battle-rework.css", import.meta.url);

test("loadouts open a detail view and can be edited in place", async () => {
	const source = await readFile(lobbyUrl, "utf8");
	assert.match(source, /setInspectDeckId\(item\.id\)/);
	assert.match(source, /className="deck-detail-modal"/);
	assert.match(source, /Modifier le deck/);
	assert.match(source, /openEditDeck\(inspectedDeck\.data\)/);
	assert.match(source, /method: "PUT"/);
	assert.match(source, /cardInstanceIds/);
});

test("deck inventory filters stay server-side and paginated", async () => {
	const source = await readFile(lobbyUrl, "utf8");
	assert.match(source, /limit: "24"/);
	assert.match(source, /params\.set\("rarity"/);
	assert.match(source, /params\.set\("minPower"/);
	assert.match(source, /params\.set\("q"/);
	assert.match(source, /sort,/);
	assert.match(source, /placeholderData: \(previous\) => previous/);
	assert.match(source, /setTimeout[\s\S]*250/);
	assert.match(source, /deck-pagination/);
});

test("deck editor owns the viewport and only the inventory scrolls", async () => {
	const css = await readFile(cssUrl, "utf8");
	assert.match(css, /\.deck-builder-modal[\s\S]*?height: min\(900px, calc\(100dvh - 20px\)\)/);
	assert.match(css, /\.deck-builder-modal \.wc-modal-body[\s\S]*?overflow: hidden !important/);
	assert.match(css, /\.deck-picker-visual[\s\S]*?overflow: auto !important/);
	assert.match(css, /\.battle-deck-list[\s\S]*?background: transparent !important/);
	assert.match(css, /grid-template-columns: repeat\(5, minmax\(0, 1fr\)\) !important/);
});
