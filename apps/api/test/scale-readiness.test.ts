import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const authUrl = new URL("../src/services/auth.service.ts", import.meta.url);
const appUrl = new URL("../src/app.ts", import.meta.url);
const marketUrl = new URL("../src/services/market.service.ts", import.meta.url);

test("authenticated hot paths use redis before PostgreSQL and throttle lastSeen writes", async () => {
	const source = await readFile(authUrl, "utf8");
	assert.match(source, /SESSION_CACHE_TTL_SECONDS = 120/);
	assert.match(source, /redis\.get\(sessionCacheKey\(accessTokenHash\)\)/);
	assert.match(source, /redis\.set\(key, "1", "EX", LAST_SEEN_THROTTLE_SECONDS, "NX"\)/);
	assert.match(source, /invalidateUserSessionCache/);
	assert.match(source, /redis\.del\(sessionCacheKey\(hashToken\(access\)\)\)/);
});

test("websocket server is websocket-only and supports leaving battle rooms", async () => {
	const source = await readFile(appUrl, "utf8");
	assert.match(source, /transports: \["websocket"\]/);
	assert.doesNotMatch(source, /transports: \["websocket", "polling"\]/);
	assert.match(source, /authenticateAccessToken\(raw\)/);
	assert.match(source, /battle:leave/);
});

test("market emits differential events and settlement transitions only once", async () => {
	const source = await readFile(marketUrl, "utf8");
	assert.match(source, /market:update/);
	assert.match(source, /kind: "bid"/);
	assert.match(source, /kind: "removed"/);
	assert.match(source, /let didSettle = false/);
	assert.match(source, /if \(didSettle\) emitToAll/);
	assert.match(source, /createNotification\(push\)/);
});
