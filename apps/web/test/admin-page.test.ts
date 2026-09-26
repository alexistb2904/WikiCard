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
