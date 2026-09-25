import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const lobbyUrl = new URL("../src/pages/BattlePage.tsx", import.meta.url);
const detailUrl = new URL("../src/pages/BattleDetailPage.tsx", import.meta.url);
const notificationsUrl = new URL("../src/components/NotificationCenter.tsx", import.meta.url);
const audioUrl = new URL("../src/stores/audio.ts", import.meta.url);
const cssUrl = new URL("../src/battle-rework.css", import.meta.url);

test("deck workshop exposes five visual slots and responsive collection search", async () => {
	const source = await readFile(lobbyUrl, "utf8");
	assert.match(source, /deck-builder-modal/);
	assert.match(source, /Array\.from\(\{ length: 5 \}\)/);
	assert.match(source, /deck-builder-slots/);
	assert.match(source, /Rechercher un nom, une rareté/);
	assert.match(source, /playTone\(isSelected \? "cardSlide" : "cardFlip"\)/);
});

test("battle result addresses the current player directly", async () => {
	const source = await readFile(detailUrl, "utf8");
	assert.match(source, /"Vous avez gagné !"/);
	assert.match(source, /"Vous avez perdu"/);
	assert.doesNotMatch(source, /Victoire de @/);
});

test("opponent profile opens its five-card showcase", async () => {
	const source = await readFile(detailUrl, "utf8");
	assert.match(source, /battle-showcase-popover/);
	assert.match(source, /showcaseSlots/);
	assert.match(source, /onMouseEnter=\{onOpen\}/);
	assert.match(source, /onClick=\{onOpen\}/);
	assert.match(source, /showcaseOpen \? "showcase-open" : ""/);
});

test("battle notifications are silent when the relevant battle screen is already visible", async () => {
	const source = await readFile(notificationsUrl, "utf8");
	assert.match(source, /battleNotificationIsInView/);
	assert.match(source, /pathname === "\/battle"/);
	assert.match(source, /pathname === `\/battle\/\$\{battleId\}`/);
	assert.match(source, /if \(inserted && !alreadyVisible\) playTone\("tap"\)/);
});

test("battle cards use a dedicated tactile card-play cue", async () => {
	const [detail, audio] = await Promise.all([readFile(detailUrl, "utf8"), readFile(audioUrl, "utf8")]);
	assert.match(detail, /playTone\("cardPlay"\)/);
	assert.match(audio, /\| "cardPlay"/);
	assert.match(audio, /playSample\("cardSlide"\)/);
	assert.match(audio, /playSample\("cardPlay", 72\)/);
});

test("mobile battle UI keeps six nav items on one row and turns hands into swipe rails", async () => {
	const css = await readFile(cssUrl, "utf8");
	assert.match(css, /grid-template-columns: repeat\(6, minmax\(0, 1fr\)\)/);
	assert.match(css, /\.battle-hand[\s\S]*?scroll-snap-type: x mandatory/);
	assert.match(css, /\.battle-round-track[\s\S]*?scroll-snap-type: x mandatory/);
	assert.match(css, /\.battle-showcase-popover[\s\S]*?position: fixed/);
	assert.match(css, /\.battle-scoreboard\.showcase-open[\s\S]*?z-index: 210/);
});

test("deck management UI exposes composition and tactical stats", async () => {
	const [source, css] = await Promise.all([readFile(lobbyUrl, "utf8"), readFile(cssUrl, "utf8")]);
	assert.match(source, /deck-detail-stats/);
	assert.match(source, /deck-detail-board/);
	assert.match(source, /deck-loadout-stats/);
	assert.match(source, /inspectedDeckStats\.power/);
	assert.match(source, /selectedDeckStats\.defense/);
	assert.match(css, /\.deck-detail-cards[\s\S]*?repeat\(5, minmax\(0, 1fr\)\)/);
	assert.match(css, /\.deck-picker-visual[\s\S]*?repeat\(4, minmax\(0, 1fr\)\)/);
});

