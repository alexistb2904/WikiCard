import assert from "node:assert/strict";
import test from "node:test";
import { buildQuestCatalog, questPeriod } from "../src/services/quest-catalog.service.js";

test("procedural quests are stable within a period and rotate across periods", () => {
	const monday = new Date("2026-09-21T10:00:00.000Z");
	const sameDay = new Date("2026-09-21T23:59:00.000Z");
	const nextDay = new Date("2026-09-22T00:01:00.000Z");
	const first = buildQuestCatalog(monday);
	assert.deepEqual(first, buildQuestCatalog(sameDay));
	assert.equal(first.length, 8);
	assert.equal(first.filter((quest) => quest.cadence === "DAILY").length, 5);
	assert.equal(first.filter((quest) => quest.cadence === "WEEKLY").length, 3);
	assert.equal(new Set(first.map((quest) => quest.key)).size, first.length);
	assert.notDeepEqual(
		first.filter((quest) => quest.cadence === "DAILY").map((quest) => quest.key),
		buildQuestCatalog(nextDay)
			.filter((quest) => quest.cadence === "DAILY")
			.map((quest) => quest.key)
	);
	assert.deepEqual(
		first.filter((quest) => quest.cadence === "WEEKLY").map((quest) => quest.key),
		buildQuestCatalog(nextDay)
			.filter((quest) => quest.cadence === "WEEKLY")
			.map((quest) => quest.key)
	);
});

test("procedural quests grant credits aligned with the premium shop economy", () => {
	for (const quest of buildQuestCatalog(new Date("2026-09-24T12:00:00.000Z"))) {
		assert.ok(quest.xpReward >= 25 && quest.xpReward <= 250);
		assert.equal(quest.packReward, 0);
		assert.ok(quest.creditReward >= 450n && quest.creditReward <= 6000n);
		assert.ok(quest.target >= 1 && quest.target <= 35);
	}
});

test("weekly period follows ISO week across year boundary", () => {
	assert.equal(questPeriod("WEEKLY", new Date("2026-12-31T12:00:00.000Z")), questPeriod("WEEKLY", new Date("2027-01-01T12:00:00.000Z")));
});


test("daily quests stay medium value while weekly quests are harder and more rewarding", () => {
	const quests = buildQuestCatalog(new Date("2026-09-24T12:00:00.000Z"));
	const daily = quests.filter((quest) => quest.cadence === "DAILY");
	const weekly = quests.filter((quest) => quest.cadence === "WEEKLY");
	assert.equal(daily.length, 5);
	assert.equal(weekly.length, 3);
	assert.ok(daily.every((quest) => quest.creditReward >= 450n && quest.creditReward <= 1000n));
	assert.ok(weekly.every((quest) => quest.creditReward >= 3200n && quest.creditReward <= 6000n));
	const dailyTotal = daily.reduce((sum, quest) => sum + quest.creditReward, 0n);
	const weeklyTotal = weekly.reduce((sum, quest) => sum + quest.creditReward, 0n);
	assert.ok(dailyTotal >= 2250n && dailyTotal <= 5000n);
	assert.ok(weeklyTotal >= 9600n && weeklyTotal <= 18000n);
	assert.ok(weekly.every((quest) => quest.target >= 6));
	assert.equal(new Set(daily.map((quest) => quest.eventType)).size, 5, "daily selection should favor distinct activities");
	assert.equal(new Set(weekly.map((quest) => quest.eventType)).size, 3, "weekly selection should favor distinct activities");
});
