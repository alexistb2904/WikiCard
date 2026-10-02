import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const cssUrl = new URL("../src/styles/core.css", import.meta.url);

test("global visual language keeps the playful casino contract", async () => {
	const css = await readFile(cssUrl, "utf8");
	assert.match(css, /--play-radius-lg:\s*26px/);
	assert.match(css, /--play-gold:\s*#f3bd63/i);
	assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
	const arcadeStart = css.indexOf("--arcade-");
	const finalBody = arcadeStart >= 0 ? css.slice(arcadeStart) : "";
	assert.ok(finalBody.length > 0);
	assert.doesNotMatch(finalBody, /\b(?:purple|pink)\b/i);
	assert.doesNotMatch(finalBody, /repeating-linear-gradient/i);
	assert.doesNotMatch(finalBody, /background-size:\s*\d+px\s+\d+px/i);
});
