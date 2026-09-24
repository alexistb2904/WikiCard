import assert from "node:assert/strict";
import test from "node:test";
import { buildQuestCatalog, questPeriod } from "../src/services/quest-catalog.service.js";

test("procedural quests are stable within a period and rotate across periods", () => {
	const monday = new Date("2026-09-21T10:00:00.000Z");
	const sameDay = new Date("2026-09-21T23:59:00.000Z");
	const nextDay = new Date("2026-09-22T00:01:00.000Z");
	const first = buildQuestCatalog(monday);
	assert.deepEqual(first, buildQuestCatalog(sameDay));
	assert.equal(first.length, 5);
	assert.equal(first.filter((quest) => quest.cadence === "DAILY").length, 3);
	assert.equal(first.filter((quest) => quest.cadence === "WEEKLY").length, 2);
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

test("procedural quests grant bounded credits and meaningful xp", () => {
	for (const quest of buildQuestCatalog(new Date("2026-09-24T12:00:00.000Z"))) {
		assert.ok(quest.xpReward >= 15 && quest.xpReward <= 90);
		assert.equal(quest.packReward, 0);
		assert.ok(quest.creditReward >= 30n && quest.creditReward <= 150n);
		assert.ok(quest.target >= 1 && quest.target <= 15);
	}
});

test("weekly period follows ISO week across year boundary", () => {
	assert.equal(questPeriod("WEEKLY", new Date("2026-12-31T12:00:00.000Z")), questPeriod("WEEKLY", new Date("2027-01-01T12:00:00.000Z")));
});
