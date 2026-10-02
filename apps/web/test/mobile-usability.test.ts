import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const arcadeUrl = new URL("../src/styles/core.css", import.meta.url);
const socialUrl = new URL("../src/styles/social.css", import.meta.url);
const marketUrl = new URL("../src/styles/commerce.css", import.meta.url);
const battleUrl = new URL("../src/styles/battle.css", import.meta.url);
const htmlUrl = new URL("../index.html", import.meta.url);

test("all shared modals keep a bounded scrollable body on touch screens", async () => {
	const css = await readFile(arcadeUrl, "utf8");

	assert.match(css, /\.wc-modal\s*\{[\s\S]*?display:\s*flex[\s\S]*?flex-direction:\s*column[\s\S]*?overflow:\s*hidden/i);
	assert.match(css, /\.wc-modal-body\s*\{[\s\S]*?flex:\s*1\s+1\s+auto[\s\S]*?overflow-y:\s*auto/i);
	assert.match(css, /\.wc-modal-body\s*\{[\s\S]*?-webkit-overflow-scrolling:\s*touch/i);
	assert.match(css, /\.wc-modal-body\s*\{[\s\S]*?touch-action:\s*pan-y/i);
	assert.match(css, /@media\s*\(max-width:\s*720px\)[\s\S]*?\.wc-modal\s*\{[\s\S]*?max-height:\s*calc\(100dvh/i);
	assert.match(css, /safe-area-inset-bottom/i);
});

test("mobile-critical game surfaces retain their own scroll paths", async () => {
	const [social, market, battle] = await Promise.all([
		readFile(socialUrl, "utf8"),
		readFile(marketUrl, "utf8"),
		readFile(battleUrl, "utf8"),
	]);

	assert.match(social, /\.friend-chat-log\s*\{[\s\S]*?overflow-y:\s*auto/i);
	assert.match(market, /\.sell-card-modal \.wc-modal-body\s*\{[\s\S]*?overflow:\s*auto/i);
	assert.match(battle, /\.deck-picker-visual\s*\{[\s\S]*?overflow:\s*auto\s*!important/i);
	assert.match(battle, /\.battle-hand[\s\S]*?scroll-snap-type:\s*x mandatory/i);
	assert.match(battle, /\.battle-round-track[\s\S]*?scroll-snap-type:\s*x mandatory/i);
});

test("mobile viewport supports safe areas without disabling zoom", async () => {
	const html = await readFile(htmlUrl, "utf8");
	assert.match(html, /name="viewport"[^>]*width=device-width[^>]*initial-scale=1\.0[^>]*viewport-fit=cover/i);
	assert.doesNotMatch(html, /user-scalable\s*=\s*no/i);
	assert.doesNotMatch(html, /maximum-scale\s*=\s*1/i);
});
