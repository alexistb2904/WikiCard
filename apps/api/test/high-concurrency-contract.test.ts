import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const packUrl = new URL("../src/services/pack.service.ts", import.meta.url);
const questUrl = new URL("../src/services/quest.service.ts", import.meta.url);
const marketRoutesUrl = new URL("../src/routes/market.routes.ts", import.meta.url);
const marketServiceUrl = new URL("../src/services/market.service.ts", import.meta.url);
const authUrl = new URL("../src/services/auth.service.ts", import.meta.url);
const socialUrl = new URL("../src/routes/social.routes.ts", import.meta.url);
const appUrl = new URL("../src/app.ts", import.meta.url);
const schemaUrl = new URL("../prisma/schema.prisma", import.meta.url);

test("pack hot path avoids text-heavy candidate transfer and batches side effects", async () => {
	const source = await readFile(packUrl, "utf8");
	assert.match(source, /indexedPackCandidates/);
	assert.match(source, /article\.description IS NOT NULL/);
	assert.match(source, /article\.extract IS NOT NULL/);
	assert.match(source, /LIMIT 24/);
	assert.match(source, /recordGameEvents\(\[/);
	assert.match(source, /packOpeningCard\.createMany/);
	assert.match(source, /cardInstance\.createMany/);
	assert.match(source, /preflightState\.packCount < 1/);
});

test("pack balance at capacity does not lock or rewrite the user row", async () => {
	const source = await readFile(packUrl, "utf8");
	const start = source.indexOf("export async function getPackBalance");
	const end = source.indexOf("export async function openPack");
	assert.ok(start >= 0 && end > start);
	const balance = source.slice(start, end);
	assert.doesNotMatch(balance, /FOR UPDATE/);
	assert.match(balance, /user\.packCount === rule\.maxPacks/);
	assert.match(balance, /updateMany/);
});

test("quest side effects aggregate multiple events in one transaction", async () => {
	const source = await readFile(questUrl, "utf8");
	assert.match(source, /export async function recordGameEvents/);
	assert.match(source, /const increments = new Map/);
	assert.match(source, /eventType: \{ in: eventTypes \}/);
	assert.match(source, /return recordGameEvents\(\[input\]\)/);
});

test("sellable market inventory paginates groups in SQL instead of slicing all groups", async () => {
	const source = await readFile(marketRoutesUrl, "utf8");
	assert.match(source, /groupBy\(\{/);
	assert.match(source, /skip: \(query\.page - 1\) \* query\.limit/);
	assert.match(source, /take: query\.limit/);
	assert.match(source, /COUNT\(DISTINCT "cardDefinitionId"\)/);
	assert.doesNotMatch(source, /grouped\.sort/);
	assert.doesNotMatch(source, /grouped\.slice/);
});

test("auction contention uses conditional claims and deterministic wallet locks", async () => {
	const source = await readFile(marketServiceUrl, "utf8");
	assert.match(source, /claimed\.count !== ids\.length/);
	assert.match(source, /walletUserIds[\s\S]*?\.sort\(\)/);
	assert.match(source, /recordGameEvents/);
});

test("session activity writes are cluster-throttled", async () => {
	const source = await readFile(authUrl, "utf8");
	assert.match(source, /auth:last-seen:/);
	assert.match(source, /"EX", 300, "NX"/);
	assert.match(source, /lastSeenAt: \{ lt:/);
});

test("high-volume read paths have compound indexes", async () => {
	const schema = await readFile(schemaUrl, "utf8");
	assert.match(schema, /@@index\(\[status, wins\(sort: Desc\), xp\(sort: Desc\)\]\)/);
	assert.match(schema, /@@index\(\[ownerId, mintedAt\(sort: Desc\), id\]\)/);
	assert.match(schema, /@@index\(\[userId, status, updatedAt\(sort: Desc\)\]\)/);
	assert.match(schema, /@@index\(\[active, power\(sort: Desc\), xp\(sort: Desc\)\]\)/);
});

test("friend messages fan out through user realtime rooms", async () => {
	const source = await readFile(socialUrl, "utf8");
	assert.match(source, /emitToUser\(user\.id, "friend-message:new", message\)/);
	assert.match(source, /emitToUser\(friendId, "friend-message:new", message\)/);
});

test("authenticated rate limiting does not collapse users behind the same NAT", async () => {
	const source = await readFile(appUrl, "utf8");
	assert.match(source, /keyGenerator:/);
	assert.match(source, /SESSION_COOKIE_NAME/);
	assert.match(source, /session:\$\{hashToken\(sessionToken\)\}/);
	assert.match(source, /ip:\$\{request\.ip\}/);
});
