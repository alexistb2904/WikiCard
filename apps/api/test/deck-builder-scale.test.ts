import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const cardsUrl = new URL("../src/routes/card.routes.ts", import.meta.url);
const decksUrl = new URL("../src/routes/deck.routes.ts", import.meta.url);
const battleUrl = new URL("../src/routes/battle.routes.ts", import.meta.url);
const realtimeUrl = new URL("../src/lib/realtime.ts", import.meta.url);
const schemaUrl = new URL("../prisma/schema.prisma", import.meta.url);

test("deck collection search is scoped, paginated and sorted on the server", async () => {
	const source = await readFile(cardsUrl, "utf8");
	assert.match(source, /ownerId: user\.id/);
	assert.match(source, /deckId: z\.string\(\)\.uuid\(\)\.optional\(\)/);
	assert.match(source, /sort: z\.enum\(\["recent", "power", "attack", "defense", "rarity", "name"\]\)/);
	assert.match(source, /minPower/);
	assert.match(source, /rarity: rarity\.optional/);
	assert.match(source, /skip: \(query\.page - 1\) \* query\.limit/);
	assert.match(source, /take: query\.limit/);
});

test("deck list is lightweight while detail and edits are explicit", async () => {
	const source = await readFile(decksUrl, "utf8");
	assert.match(source, /_count: \{ select: \{ cards: true \} \}/);
	assert.match(source, /cardCount: _count\.cards/);
	assert.match(source, /app\.get\("\/decks\/:id"/);
	assert.match(source, /app\.put\("\/decks\/:id"/);
	assert.match(source, /isolationLevel: "Serializable"/);
	assert.match(source, /Ce deck est engagé dans un combat en cours/);
	assert.match(source, /Deck must contain/);
});

test("battle actions emit room updates so polling remains only a fallback", async () => {
	const [battle, realtime] = await Promise.all([readFile(battleUrl, "utf8"), readFile(realtimeUrl, "utf8")]);
	assert.match(realtime, /emitToBattle/);
	assert.match(battle, /emitToBattle\(id, "battle:update", result\)/);
	assert.match(battle, /emitToBattle\(id, "battle:update", \{ status: "ACTIVE" \}\)/);
});

test("collection hot paths have dedicated database indexes", async () => {
	const schema = await readFile(schemaUrl, "utf8");
	assert.match(schema, /@@index\(\[ownerId, status, mintedAt\(sort: Desc\)\]\)/);
	assert.match(schema, /@@index\(\[ownerId, recycledAt, cardDefinitionId\]\)/);
	assert.match(schema, /@@index\(\[rarityScore\(sort: Desc\)\]\)/);
	assert.match(schema, /@@index\(\[attack\(sort: Desc\)\]\)/);
	assert.match(schema, /@@index\(\[defense\(sort: Desc\)\]\)/);
});
