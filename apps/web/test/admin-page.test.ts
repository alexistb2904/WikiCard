import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("administration navigation has no editable quest section", async () => {
  const source = await readFile(new URL("../src/pages/AdminPage.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /\["quests", "Quêtes"/);
  assert.doesNotMatch(source, /admin\/quests/);
});
