import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const questsUrl = new URL("../src/pages/QuestsPage.tsx", import.meta.url);

test("quest journal surfaces permanent collection achievements and huge rewards clearly", async () => {
	const source = await readFile(questsUrl, "utf8");
	assert.match(source, /Collections permanentes/);
	assert.match(source, /objectifs ultimes, sans limite de temps/);
	assert.match(source, /formatNumber/);
	assert.match(source, /crédits/);
	assert.match(source, /packs?\{quest\.packReward > 1 \? "s" : ""\} bonus/);
});
