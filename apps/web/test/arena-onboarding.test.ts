import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const rulesUrl = new URL("../src/features/battle-arena/BattleRulesIntro.tsx", import.meta.url);
const pageUrl = new URL("../src/features/battle-arena/ArenaBattlePage.tsx", import.meta.url);
const fallbackUrl = new URL("../src/features/battle-arena/BattleFallback2D.tsx", import.meta.url);
const physicalUrl = new URL("../src/features/battle-arena/PhysicalWikiCard.tsx", import.meta.url);
const cssUrl = new URL("../src/features/battle-arena/arena.css", import.meta.url);

test("arena teaches the complete game before the first timed turn", async () => {
	const [rules, page] = await Promise.all([readFile(rulesUrl, "utf8"), readFile(pageUrl, "utf8")]);
	for (const marker of ["01 · OBJECTIF", "02 · VOTRE TOUR", "03 · CONTRÔLE", "04 · FOCUS", "05 · TIMER"]) {
		assert.match(rules, new RegExp(marker.replace("·", "\\·")));
	}
	assert.match(rules, /82 \+ 43/);
	assert.match(rules, /20 secondes/);
	assert.match(page, /\/battles\/\$\{battle\.id\}\/ready/);
	assert.match(page, /phase === "BRIEFING"/);
	assert.match(page, /Briefing obligatoire/);
});

test("2D arena reuses the canonical WikiCard instead of cropped battle thumbnails", async () => {
	const source = await readFile(fallbackUrl, "utf8");
	assert.match(source, /import \{ WikiCard \}/);
	assert.match(source, /<WikiCard card=\{card\} compact effect="none"/);
	assert.doesNotMatch(source, /<img[^>]+height/);
});

test("physical cards invalidate demand rendering after async artwork loads", async () => {
	const source = await readFile(physicalUrl, "utf8");
	assert.match(source, /image\.onload = \(\) => draw\(image, true\)/);
	assert.match(source, /if \(notify\) onAsyncUpdate\(\)/);
	assert.match(source, /meshPhysicalMaterial map=\{art\.texture\}/);
	assert.match(source, /article\.description/);
});

test("arena UI rounds controls while keeping the physical board square", async () => {
	const css = await readFile(cssUrl, "utf8");
	assert.match(css, /\.arena-zone-rail button[\s\S]*?border-radius:\s*12px/);
	assert.match(css, /\.arena-action-bar[\s\S]*?border-radius:\s*15px/);
	assert.match(css, /\.arena-rules-dialog[\s\S]*?border-radius:\s*22px/);
	const stageBlock = css.match(/\.arena-stage\s*\{([\s\S]*?)\}/)?.[1] ?? "";
	assert.doesNotMatch(stageBlock, /border-radius/);
});
