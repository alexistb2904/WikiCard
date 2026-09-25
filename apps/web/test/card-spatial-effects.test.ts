import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const cardUrl = new URL("../src/components/WikiCard.tsx", import.meta.url);
const detailUrl = new URL("../src/components/CardDetailModal.tsx", import.meta.url);
const openingUrl = new URL("../src/components/PackOpening.tsx", import.meta.url);
const effectsUrl = new URL("../src/card-effects.css", import.meta.url);
const mainUrl = new URL("../src/main.tsx", import.meta.url);

test("WikiCard batches pointer parallax work and exposes effect contexts", async () => {
	const card = await readFile(cardUrl, "utf8");
	assert.match(card, /requestAnimationFrame\(commitPointerFrame\)/);
	assert.match(card, /getBoundingClientRect\(\)/);
	assert.match(card, /data-card-effect=\{effect\}/);
	assert.match(card, /\(hover: hover\) and \(pointer: fine\) and \(min-width: 761px\)/);
	assert.match(card, /onPointerCancel=\{resetParallax\}/);
	assert.match(card, /prefers-reduced-motion: reduce/);
	assert.doesNotMatch(card, /framer-motion|motion\.button|useReducedMotion/);
	assert.match(card, /--mx", "50%"/);
	assert.match(card, /--my", "50%"/);
	assert.match(card, /--art-x/);
	assert.match(card, /--art-y/);
});

test("detail, opening and summary select their intended card effect intensity", async () => {
	const [detail, opening] = await Promise.all([readFile(detailUrl, "utf8"), readFile(openingUrl, "utf8")]);
	assert.match(detail, /<WikiCard card=\{card\} effect="detail" \/>/);
	assert.match(opening, /card=\{current\.definition\} effect="opening"/);
	assert.match(opening, /card=\{entry\.definition\}[\s\S]*?compact[\s\S]*?effect="summary"/);
});

test("rarity materials include top-tier distinct finishes and adaptive motion guards", async () => {
	const css = await readFile(effectsUrl, "utf8");
	for (const rarity of ["BASIC", "COMMON", "ULTRA_COMMON", "RARE", "ULTRA_RARE", "LEGENDARY", "MYTHIC"]) {
		assert.match(css, new RegExp(`\\.wiki-card\\[data-rarity="${rarity}"\\]`));
	}
	assert.match(css, /data-rarity="LEGENDARY"[\s\S]*?card-holo/);
	assert.match(css, /data-rarity="MYTHIC"[\s\S]*?conic-gradient/);
	assert.match(css, /data-tilt="active"[\s\S]*?will-change:\s*transform/);
	assert.match(css, /data-card-effect="catalog"\]\:\:after[\s\S]*?inset 0 0 0 1px/);
	assert.match(css, /\.wiki-card\[data-rarity\] \.card-holo\s*\{[\s\S]*?opacity:\s*var\(--card-holo-idle\)/);
	assert.match(css, /--press-scale:\s*0\.985/);
	assert.match(css, /@media \(prefers-reduced-motion: reduce\), \(max-width: 760px\), \(hover: none\) and \(pointer: coarse\)/);
	assert.match(css, /animation:\s*none\s*!important/);
});

test("card effects load after other visual layers", async () => {
	const main = await readFile(mainUrl, "utf8");
	const effects = main.indexOf('import "./card-effects.css";');
	const moderation = main.indexOf('import "./admin-moderation.css";');
	assert.ok(effects > moderation);
	assert.equal(effects, main.lastIndexOf('import "./card-effects.css";'));
});
