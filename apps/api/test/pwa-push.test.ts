import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const schemaUrl = new URL("../prisma/schema.prisma", import.meta.url);
const migrationUrl = new URL("../prisma/migrations/20260925100500_pwa_push_notifications/migration.sql", import.meta.url);
const profileRoutesUrl = new URL("../src/routes/profile.routes.ts", import.meta.url);
const pushServiceUrl = new URL("../src/services/push.service.ts", import.meta.url);
const notificationServiceUrl = new URL("../src/services/notification.service.ts", import.meta.url);
const marketServiceUrl = new URL("../src/services/market.service.ts", import.meta.url);
const questServiceUrl = new URL("../src/services/quest.service.ts", import.meta.url);
const guildRoutesUrl = new URL("../src/routes/guild.routes.ts", import.meta.url);
const guildCompetitionUrl = new URL("../src/services/guild-competition.service.ts", import.meta.url);
const packageUrl = new URL("../package.json", import.meta.url);

test("push subscriptions and stable VAPID keys are persisted", async () => {
	const [schema, migration, pkg] = await Promise.all([
		readFile(schemaUrl, "utf8"),
		readFile(migrationUrl, "utf8"),
		readFile(packageUrl, "utf8"),
	]);
	assert.match(schema, /model PushSubscription/);
	assert.match(schema, /endpoint\s+String\s+@unique/);
	assert.match(schema, /model PushVapidKey/);
	assert.match(migration, /CREATE TABLE "PushSubscription"/);
	assert.match(migration, /CREATE TABLE "PushVapidKey"/);
	assert.match(pkg, /"web-push"/);
});

test("authenticated API exposes subscribe and unsubscribe endpoints", async () => {
	const source = await readFile(profileRoutesUrl, "utf8");
	assert.match(source, /GET|app\.get\("\/push\/config"/);
	assert.match(source, /app\.post\("\/push\/subscriptions"/);
	assert.match(source, /app\.delete\("\/push\/subscriptions"/);
	assert.match(source, /prisma\.pushSubscription\.upsert/);
	assert.match(source, /sendPushNotification/);
});

test("push delivery removes expired endpoints and targets useful routes", async () => {
	const source = await readFile(pushServiceUrl, "utf8");
	assert.match(source, /generateVAPIDKeys/);
	assert.match(source, /sendNotification/);
	assert.match(source, /statusCode === 404 \|\| statusCode === 410/);
	assert.match(source, /pushSubscription\.deleteMany/);
	assert.match(source, /\/battle\//);
	assert.match(source, /"\/market"/);
	assert.match(source, /"\/friends"/);
});

test("all existing notification families feed PWA push delivery", async () => {
	const [notifications, market, quests, guildRoutes, guildCompetition] = await Promise.all([
		readFile(notificationServiceUrl, "utf8"),
		readFile(marketServiceUrl, "utf8"),
		readFile(questServiceUrl, "utf8"),
		readFile(guildRoutesUrl, "utf8"),
		readFile(guildCompetitionUrl, "utf8"),
	]);
	assert.match(notifications, /sendNotificationPush/);
	assert.match(market, /AUCTION_OUTBID[\s\S]*sendNotificationPush/);
	assert.match(market, /AUCTION_WON/);
	assert.match(market, /CARD_SOLD/);
	assert.match(quests, /QUEST_COMPLETE[\s\S]*sendNotificationPush/);
	assert.match(guildRoutes, /GUILD_WISH_FULFILLED[\s\S]*sendPushNotification/);
	assert.match(guildCompetition, /GUILD_WEEK_WINNER[\s\S]*sendPushNotification/);
});


test("viewed notifications are removed instead of kept as history", async () => {
	const source = await readFile(profileRoutesUrl, "utf8");
	assert.match(source, /findMany\(\{ where: \{ userId: user\.id, readAt: null \}/);
	assert.match(source, /notification\.deleteMany\(\{ where: \{ userId: user\.id \} \}\)/);
	assert.match(source, /notification\.deleteMany\(\{ where: \{ id, userId: user\.id \} \}\)/);
});
