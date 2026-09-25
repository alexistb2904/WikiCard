import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const realtimeUrl = new URL("../src/lib/realtime.ts", import.meta.url);
const notificationsUrl = new URL("../src/components/NotificationCenter.tsx", import.meta.url);
const marketUrl = new URL("../src/pages/MarketPage.tsx", import.meta.url);
const battleUrl = new URL("../src/pages/BattleDetailPage.tsx", import.meta.url);
const battleLobbyUrl = new URL("../src/pages/BattlePage.tsx", import.meta.url);
const friendsUrl = new URL("../src/pages/FriendsPage.tsx", import.meta.url);
const homeUrl = new URL("../src/pages/HomePage.tsx", import.meta.url);
const authSessionUrl = new URL("../src/lib/auth-session.ts", import.meta.url);

test("client owns a single websocket transport", async () => {
	const [realtime, notifications, battle] = await Promise.all([
		readFile(realtimeUrl, "utf8"),
		readFile(notificationsUrl, "utf8"),
		readFile(battleUrl, "utf8"),
	]);
	assert.match(realtime, /let socket: Socket \| null = null/);
	assert.match(realtime, /transports: \["websocket"\]/);
	assert.match(notifications, /getRealtimeSocket/);
	assert.match(battle, /getRealtimeSocket/);
	assert.doesNotMatch(notifications, /from "socket\.io-client"/);
	assert.doesNotMatch(battle, /from "socket\.io-client"/);
});

test("high-frequency polling has been replaced by realtime plus slow safety resync", async () => {
	const sources = await Promise.all([marketUrl, battleUrl, battleLobbyUrl, friendsUrl, homeUrl, notificationsUrl].map((url) => readFile(url, "utf8")));
	for (const source of sources) {
		assert.doesNotMatch(source, /refetchInterval:\s*(?:8_000|15_000|20_000|30_000|60_000)/);
	}
	assert.match(sources.join("\n"), /BACKGROUND_RESYNC_MS/);
	assert.match(sources[0], /market:update/);
	assert.match(sources[3], /friend:message/);
});

test("market bid events patch cached auctions without refetching every bid", async () => {
	const source = await readFile(marketUrl, "utf8");
	assert.match(source, /setQueriesData<MarketPayload>/);
	assert.match(source, /currentPrice: update\.currentPrice/);
	assert.match(source, /_count: \{ bids: auction\._count\.bids \+ 1 \}/);
});

test("session refresh reconnects realtime in the same tab and other tabs", async () => {
	const [realtime, authSession] = await Promise.all([readFile(realtimeUrl, "utf8"), readFile(authSessionUrl, "utf8")]);
	assert.match(authSession, /SESSION_REFRESH_EVENT/);
	assert.match(authSession, /localStorage\.setItem\(SESSION_REFRESH_STORAGE_KEY/);
	assert.match(realtime, /reconnectAfterSessionRefresh/);
	assert.match(realtime, /addEventListener\(SESSION_REFRESH_EVENT/);
	assert.match(realtime, /event\.key === SESSION_REFRESH_STORAGE_KEY/);
});
