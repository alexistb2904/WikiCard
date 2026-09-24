import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const cssUrl = new URL("../src/direction.css", import.meta.url);

test("global visual language keeps the playful casino contract", async () => {
  const css = await readFile(cssUrl, "utf8");
  assert.match(css, /--play-radius-lg:\s*26px/);
  assert.match(css, /--play-gold:\s*#f3bd63/i);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.doesNotMatch(css, /background-size:\s*42px\s+42px,\s*42px\s+42px/i, "legacy technical grid background must stay removed");
});
