import assert from "node:assert/strict";
import test from "node:test";
import { buildQuestCatalog } from "../src/services/quest-catalog.service.js";

test("buildQuestCatalog is stable and snapshots starter Basic IDs", () => {
  const first = buildQuestCatalog({ starterBasicDefinitionIds: ["basic-b", "basic-a", "basic-a"] });
  const second = buildQuestCatalog({ starterBasicDefinitionIds: ["basic-a", "basic-b"] });

  assert.deepEqual(first, second);
  assert.equal(new Set(first.map((quest) => quest.key)).size, first.length);
  assert.ok(first.filter((quest) => quest.cadence === "DAILY").every((quest) => quest.target >= 1 && quest.target <= 5));
  assert.ok(first.filter((quest) => quest.cadence === "WEEKLY" && quest.eventType === "OBTAIN_CARD").every((quest) => quest.target >= 10 && quest.target <= 20));
  assert.deepEqual(first.find((quest) => quest.eventType === "COMPLETE_BASIC_STARTER_SET")?.metadata, { definitionIds: ["basic-a", "basic-b"] });
});
