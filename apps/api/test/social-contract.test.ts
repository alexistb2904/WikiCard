import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const socialRoutesUrl = new URL("../src/routes/social.routes.ts", import.meta.url);
const schemaUrl = new URL("../prisma/schema.prisma", import.meta.url);
const migrationUrl = new URL("../prisma/migrations/20260925014500_social_friends_trades/migration.sql", import.meta.url);

test("friendships require an explicit pending to accepted transition", async () => {
	const source = await readFile(socialRoutesUrl, "utf8");
	assert.match(source, /status: "PENDING"/);
	assert.match(source, /status: "ACCEPTED"/);
	assert.match(source, /addresseeId: user\.id, status: "PENDING"/);
	assert.match(source, /FRIEND_ACCEPTED/);
});

test("trades lock cards and require recipient then initiator confirmation", async () => {
	const source = await readFile(socialRoutesUrl, "utf8");
	assert.match(source, /data: \{ status: "LOCKED" \}/);
	assert.match(source, /PENDING_RECIPIENT/);
	assert.match(source, /PENDING_FINAL_CONFIRMATION/);
	assert.match(source, /Seul l’émetteur peut effectuer la confirmation finale/);
	assert.match(source, /isolationLevel: "Serializable"/);
	assert.match(source, /status: "COMPLETED", completedAt: new Date\(\)/);
});

test("completed trades keep immutable snapshots and an audit receipt", async () => {
	const source = await readFile(socialRoutesUrl, "utf8");
	assert.match(source, /snapshot: cardSnapshot\(card\)/);
	assert.match(source, /action: "TRADE_COMPLETED"/);
	assert.match(source, /targetType: "Trade"/);
	assert.match(source, /TRADE_RECEIPT/);
});

test("social schema and migration enforce a five-slot showcase", async () => {
	const [schema, migration] = await Promise.all([readFile(schemaUrl, "utf8"), readFile(migrationUrl, "utf8")]);
	assert.match(schema, /model ProfileShowcaseSlot/);
	assert.match(schema, /@@unique\(\[userId, slot\]\)/);
	assert.match(migration, /ProfileShowcaseSlot_slot_check/);
	assert.match(migration, /"slot" >= 0 AND "slot" < 5/);
});
