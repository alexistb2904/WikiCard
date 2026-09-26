import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const mainUrl = new URL("../src/main.tsx", import.meta.url);
const marketUrl = new URL("../src/pages/MarketPage.tsx", import.meta.url);
const marketCssUrl = new URL("../src/styles/commerce.css", import.meta.url);

test("stale Vite route chunks trigger a guarded refresh after a deployment", async () => {
	const main = await readFile(mainUrl, "utf8");
	assert.match(main, /vite:preloadError/);
	assert.match(main, /Failed to fetch dynamically imported module/);
	assert.match(main, /sessionStorage\.getItem\(CHUNK_RELOAD_KEY\)/);
	assert.match(main, /sessionStorage\.setItem\(CHUNK_RELOAD_KEY, asset\)/);
	assert.match(main, /window\.location\.reload\(\)/);
	assert.match(main, /unhandledrejection/);
});

test("sell modal separates card selection from auction configuration", async () => {
	const market = await readFile(marketUrl, "utf8");
	assert.match(market, /sell-card-catalog/);
	assert.match(market, /sell-selection-summary/);
	assert.match(market, /sell-duration-options/);
	assert.match(market, /startingPrice/);
	assert.match(market, /totalStartingPrice/);
	assert.match(market, /Chaque exemplaire sera créé comme une enchère distincte/);
	assert.match(market, /WikiCard card=\{group\.definition\} compact onClick=\{choose\}/);
});

test("commerce CSS stays after shell styles with readable desktop and mobile grids", async () => {
	const [main, css] = await Promise.all([readFile(mainUrl, "utf8"), readFile(marketCssUrl, "utf8")]);
	const navbar = main.indexOf('import "./styles/shell.css";');
	const market = main.indexOf('import "./styles/commerce.css";');
	assert.ok(navbar >= 0);
	assert.ok(market > navbar);
	assert.match(css, /\.sell-card-modal\s*\{[\s\S]*?width:\s*min\(1280px/i);
	assert.match(css, /\.sell-picker-grid\s*\{[\s\S]*?repeat\(3,/i);
	assert.match(css, /@media \(max-width: 560px\)[\s\S]*?\.sell-picker-grid\s*\{[\s\S]*?grid-template-columns:\s*1fr/i);
	assert.match(css, /\.sell-card-catalog\s*\{[\s\S]*?overflow:\s*auto/i);
});
