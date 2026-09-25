import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const homeUrl = new URL("../src/pages/HomePage.tsx", import.meta.url);
const friendsUrl = new URL("../src/pages/FriendsPage.tsx", import.meta.url);
const notificationsUrl = new URL("../src/components/NotificationCenter.tsx", import.meta.url);
const battleUrl = new URL("../src/pages/BattleDetailPage.tsx", import.meta.url);
const realtimeUrl = new URL("../src/lib/realtime.ts", import.meta.url);

test("pack countdown is local between sparse server synchronizations", async () => {
	const source = await readFile(homeUrl, "utf8");
	assert.match(source, /refetchInterval: 60_000/);
	assert.match(source, /setInterval\(\(\) => setNow\(Date\.now\(\)\), 1_000\)/);
	assert.match(source, /displayBalance\(packs, now\)/);
	assert.match(source, /data\.packBalance/);
	assert.match(source, /setQueryData<PackBalance>\(\["packs"\]/);
	assert.doesNotMatch(source, /invalidateQueries\(\{ queryKey: \["packs"\] \}\)/);
});

test("trade inventory is lazy and does not load merely by visiting friends", async () => {
	const source = await readFile(friendsUrl, "utf8");
	assert.match(source, /enabled: Boolean\(tradeTarget \|\| respondTrade\)/);
	assert.match(source, /staleTime: 10_000/);
});

test("notification history only polls while its panel is visible", async () => {
	const source = await readFile(notificationsUrl, "utf8");
	assert.match(source, /enabled: open/);
	assert.match(source, /refetchInterval: open \? 30_000 : false/);
});

test("notifications and battles share one browser realtime connection", async () => {
	const [notifications, battle, realtime] = await Promise.all([
		readFile(notificationsUrl, "utf8"),
		readFile(battleUrl, "utf8"),
		readFile(realtimeUrl, "utf8"),
	]);
	assert.match(notifications, /acquireRealtimeSocket/);
	assert.match(battle, /acquireRealtimeSocket/);
	assert.match(battle, /battle:leave/);
	assert.match(realtime, /let consumers = 0/);
	assert.match(realtime, /socket\.disconnect\(\)/);
});

test("friend chat rides the shared realtime socket with a sparse polling fallback", async () => {
	const source = await readFile(friendsUrl, "utf8");
	assert.match(source, /friend-message:new/);
	assert.match(source, /acquireRealtimeSocket/);
	assert.match(source, /refetchInterval: chatTarget \? 30_000 : false/);
	assert.match(source, /setQueryData<FriendMessagesPayload>/);
	assert.doesNotMatch(source, /refetchInterval: chatTarget \? 8_000 : false/);
});
