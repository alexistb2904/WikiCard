import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const mainUrl = new URL("../src/main.tsx", import.meta.url);
const themeUrl = new URL("../src/styles/core.css", import.meta.url);

function visualSlices(css: string) {
	const playhouseStart = css.indexOf("--play-gold:");
	const arcadeStart = css.indexOf("--arcade-", Math.max(0, playhouseStart + 1));
	return {
		playhouse: playhouseStart >= 0 ? css.slice(playhouseStart, arcadeStart > playhouseStart ? arcadeStart : undefined) : "",
		arcade: arcadeStart >= 0 ? css.slice(arcadeStart) : "",
	};
}

test("historical visual layers are consolidated into one core stylesheet", async () => {
	const main = await readFile(mainUrl, "utf8");
	const core = main.indexOf('import "./styles/core.css";');
	assert.ok(core >= 0);
	assert.equal(core, main.lastIndexOf('import "./styles/core.css";'));
	assert.doesNotMatch(main, /import "\.\/(?:styles|experience|atelier|direction|casino|arcade)\.css";/);
});

test("Playhouse Casino contract is preserved inside the consolidated core", async () => {
	const css = await readFile(themeUrl, "utf8");
	const { playhouse } = visualSlices(css);
	assert.match(css, /--play-gold:\s*#f3bd63/i);
	assert.match(css, /--play-mint:\s*#82d8b7/i);
	assert.match(css, /--play-radius-lg:\s*26px/i);
	assert.ok(playhouse.length > 0);
	assert.doesNotMatch(playhouse, /repeating-linear-gradient/i);
	assert.doesNotMatch(playhouse, /\b(?:purple|pink)\b/i);
	assert.doesNotMatch(playhouse, /background-size:\s*\d+px\s+\d+px/i);
	assert.match(playhouse, /\.opening-stage-lines,[\s\S]*?display:\s*none/);
	assert.match(playhouse, /\.wc-panel\s*\{[\s\S]*?border-radius:\s*var\(--play-radius-lg\)/);
	assert.match(playhouse, /\.wc-button\s*\{[\s\S]*?border-radius:\s*16px/);
	assert.match(playhouse, /\.atlas-topbar\s*\{[\s\S]*?border-radius:\s*24px/);
	assert.match(playhouse, /@keyframes\s+playhouse-enter/);
	assert.match(playhouse, /@keyframes\s+playhouse-bob/);
});

test("Arcade Royale remains the final section of the consolidated core", async () => {
	const css = await readFile(themeUrl, "utf8");
	const { arcade } = visualSlices(css);
	assert.ok(arcade.length > 0);
	assert.doesNotMatch(arcade, /repeating-linear-gradient/i);
	assert.doesNotMatch(arcade, /\b(?:purple|pink)\b/i);
	assert.doesNotMatch(arcade, /background-size:\s*\d+px\s+\d+px/i);
	assert.match(arcade, /body::before,[\s\S]*?filter:\s*blur\(/);
	assert.match(arcade, /\.atlas-topbar\s*\{[\s\S]*?background:\s*transparent/);
	assert.match(arcade, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
});
