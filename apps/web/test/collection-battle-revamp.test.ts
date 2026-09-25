import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const collectionUrl = new URL("../src/pages/CollectionPage.tsx", import.meta.url);
const battleUrl = new URL("../src/pages/BattlePage.tsx", import.meta.url);
const battleCssUrl = new URL("../src/battle-rework.css", import.meta.url);

test("collection exposes sort direction and optimized bulk recycle selection", async () => {
	const collection = await readFile(collectionUrl, "utf8");
	assert.match(collection, /direction.*asc.*desc/s);
	assert.match(collection, /\/collection\/recycle\/bulk/);
	assert.match(collection, /idempotency-key/);
	assert.match(collection, /selectionMode/);
	assert.match(collection, /Sélectionner la page/);
	assert.doesNotMatch(collection, /Sparkles/);
	assert.match(collection, /library && <div className="header-spark"><BookOpen/);
});

test("battle lobby supports friends and surfaces pending invitations", async () => {
	const [battle, css] = await Promise.all([readFile(battleUrl, "utf8"), readFile(battleCssUrl, "utf8")]);
	assert.match(battle, /api<FriendsResponse>\("\/friends"\)/);
	assert.match(battle, /Choisir un ami/);
	assert.match(battle, /Pseudo libre/);
	assert.match(battle, /INVITATION EN ATTENTE/);
	assert.match(battle, /\/battles\/\$\{battleId\}\/accept/);
	assert.match(battle, /\/battles\/\$\{battleId\}\/decline/);
	assert.match(battle, /battle-protocol-track/);
	assert.match(css, /battle-pending-panel/);
	assert.match(battle, /friendOpponent/);
	assert.match(css, /prefers-reduced-motion/);
});
