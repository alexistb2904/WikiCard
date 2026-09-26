import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const openingUrl = new URL("../src/components/PackOpening.tsx", import.meta.url);
const cssUrl = new URL("../src/styles/core.css", import.meta.url);
const cardEffectsUrl = new URL("../src/styles/cards.css", import.meta.url);

test("pack summary exposes auction and recycle actions", async () => {
	const opening = await readFile(openingUrl, "utf8");
	assert.match(opening, /Mettre aux enchères/);
	assert.match(opening, /Poubelle/);
	assert.match(opening, /\/market\/auctions/);
	assert.match(opening, /\/collection\/\$\{cardInstanceId\}\/recycle/);
	assert.match(opening, /"idempotency-key": key/);
	assert.match(opening, /recycleKeys\.current/);
	assert.match(opening, /requestPushNotificationsFromGameplayAction\(\)/);
});

test("pack summary actions are always visible on desktop and tap-revealed on mobile", async () => {
	const [opening, css] = await Promise.all([readFile(openingUrl, "utf8"), readFile(cssUrl, "utf8")]);
	assert.match(opening, /setMobileActionCardId/);
	assert.match(css, /\.pack-card-actions\s*\{[\s\S]*?display:\s*grid/i);
	assert.match(css, /@media \(max-width: 720px\)[\s\S]*?\.pack-card-actions\s*\{[\s\S]*?display:\s*none/i);
	assert.match(css, /\.pack-summary-card\.is-actions-open \.pack-card-actions\s*\{[\s\S]*?display:\s*grid/i);
	assert.match(css, /\.pack-action-modal\s*\{[\s\S]*?width:\s*min\(480px, 100%\)/i);
});

test("recycle UI keeps one stable idempotency key per card retry", async () => {
	const opening = await readFile(openingUrl, "utf8");
	assert.match(opening, /const existing = recycleKeys\.current\.get\(cardInstanceId\)/);
	assert.match(opening, /recycleKeys\.current\.set\(cardInstanceId, key\)/);
	assert.match(opening, /recycleCard\.mutate\(\{ cardInstanceId: trashCard\.cardInstanceId, key: recycleKey\(trashCard\.cardInstanceId\) \}\)/);
});


test("demo pack mode reuses the opening while removing inventory actions", async () => {
	const opening = await readFile(openingUrl, "utf8");
	assert.match(opening, /demoMode = false/);
	assert.match(opening, /!demoMode && \(actionState/);
	assert.match(opening, /!demoMode && auctionCard/);
	assert.match(opening, /!demoMode && trashCard/);
	assert.match(opening, /CRÉER UN COMPTE/);
	assert.match(opening, /onCreateAccount \?\? closeOpening/);
	assert.match(opening, /summary-actions-demo/);
});


test("pack recycle reward is no longer hard-coded and long titles have a fixed reveal slot", async () => {
	const [opening, effects] = await Promise.all([readFile(openingUrl, "utf8"), readFile(cardEffectsUrl, "utf8")]);
	assert.doesNotMatch(opening, /Poubelle <span>\+1 C<\/span>/);
	assert.match(opening, /recycleRewards\[entry\.cardInstanceId\]/);
	assert.match(opening, /className="reveal-title-slot"/);
	assert.match(effects, /\.reveal-title-slot\s*\{[\s\S]*?height:\s*clamp\(124px, 16vh, 172px\)/i);
	assert.match(effects, /\.pack-stage\.rarity-ultra-rare\s*\{[\s\S]*?--rarity-accent:\s*#c7a9ef/i);
});
