import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const openingUrl = new URL("../src/components/PackOpening.tsx", import.meta.url);
const previewUrl = new URL("../src/components/PackPreviewCard.tsx", import.meta.url);
const visualsUrl = new URL("../src/components/PackOpeningVisuals.tsx", import.meta.url);
const assetsUrl = new URL("../src/lib/pack-assets.ts", import.meta.url);
const cssUrl = new URL("../src/pack-opening-image.css", import.meta.url);
const mainUrl = new URL("../src/main.tsx", import.meta.url);

test("boosters use raster artwork instead of generated SVG cards", async () => {
	const preview = await readFile(previewUrl, "utf8");
	const assets = await readFile(assetsUrl, "utf8");
	assert.match(preview, /<img className="pack-preview-card"/);
	assert.doesNotMatch(preview, /<svg/);
	assert.match(assets, /booster-pack-vert/);
	assert.match(assets, /pack-chanceux-bleu/);
	assert.match(assets, /booster-elite-violet/);
});

test("pack opening tears image pieces then reveals cards from an overlapped stack", async () => {
	const opening = await readFile(openingUrl, "utf8");
	const visuals = await readFile(visualsUrl, "utf8");
	const css = await readFile(cssUrl, "utf8");
	const main = await readFile(mainUrl, "utf8");
	assert.match(opening, /PackOpeningBooster/);
	assert.match(opening, /OpeningCardStack/);
	assert.match(opening, /setTearing\(true\)/);
	assert.match(visuals, /pack-cut-piece-4/);
	assert.match(visuals, /pack-emerging-stack/);
	assert.match(visuals, /AnimatePresence/);
	assert.match(visuals, /cardKeys\.slice\(currentIndex, currentIndex \+ 5\)/);
	assert.match(visuals, /key={cardKey}/);
	assert.match(visuals, /zIndex: 40/);
	assert.match(visuals, /x: quickMode \? -82 : -175/);
	assert.doesNotMatch(opening, /key={current\.id}/);
	assert.match(css, /\.opening-stack-card/);
	assert.match(css, /@keyframes image-pack-tear-4/);
	assert.match(css, /@keyframes image-pack-card-emerge/);
	assert.match(main, /pack-opening-image\.css/);
});
