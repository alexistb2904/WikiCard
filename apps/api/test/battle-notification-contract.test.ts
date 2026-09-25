import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const battleRoutesUrl = new URL("../src/routes/battle.routes.ts", import.meta.url);
const battleServiceUrl = new URL("../src/services/battle.service.ts", import.meta.url);

test("battle detail exposes participant showcase cards without exposing the opponent deck", async () => {
	const source = await readFile(battleRoutesUrl, "utf8");
	assert.match(source, /showcaseSlots:/);
	assert.match(source, /take: 5/);
	assert.match(source, /definition: \{ include: \{ article: true \} \}/);
	assert.match(source, /player\.userId === user\.id \? ownDeck : player\.deck/);
});

test("first move of a round notifies the opponent once", async () => {
	const source = await readFile(battleServiceUrl, "utf8");
	assert.match(source, /inserted && Object\.keys\(actions\)\.length === 1/);
	assert.match(source, /type: "BATTLE_MOVE"/);
	assert.match(source, /Votre adversaire a joué/);
	assert.match(source, /metadata: \{ battleId: battle\.id, turn: turnNumber \}/);
});
