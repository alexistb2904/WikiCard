import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const marketUrl = new URL("../src/pages/MarketPage.tsx", import.meta.url);
const marketCssUrl = new URL("../src/market-grid-fix.css", import.meta.url);
const loginUrl = new URL("../src/pages/LoginPage.tsx", import.meta.url);
const legalUrl = new URL("../src/pages/LegalPage.tsx", import.meta.url);
const routerUrl = new URL("../src/router.tsx", import.meta.url);
const footerUrl = new URL("../src/components/SiteFooter.tsx", import.meta.url);

test("market uses the live auction exchange layout and player filters", async () => {
	const market = await readFile(marketUrl, "utf8");
	assert.match(market, /market-ticker/);
	assert.match(market, /market-toolbar-rework/);
	assert.match(market, /marketView/);
	assert.match(market, /marketSort/);
	assert.match(market, /auction-lot-number/);
	assert.match(market, /Dernière chance/);
	assert.match(market, /Mes ventes/);
	assert.match(market, /Surenchérir/);
});

test("market exchange CSS overrides the old sparse listing grid responsively", async () => {
	const css = await readFile(marketCssUrl, "utf8");
	assert.match(css, /\.market-page \.market-grid\.market-grid-rework/);
	assert.match(css, /repeat\(auto-fit, minmax\(430px, 1fr\)\)/);
	assert.match(css, /\.auction-lot\s*\{/);
	assert.match(css, /\.auction-lot-stats/);
	assert.match(css, /@media \(max-width: 620px\)/);
});

test("password authentication includes local captcha, honeypot and adult confirmation", async () => {
	const login = await readFile(loginUrl, "utf8");
	assert.match(login, /\/auth\/captcha\?purpose=/);
	assert.match(login, /captchaAnswer/);
	assert.match(login, /auth-honeypot/);
	assert.match(login, /Je confirme avoir au moins 18 ans/);
	assert.match(login, /community-rules/);
});

test("legal pages include community rules and stronger fair-play terms", async () => {
	const [legal, router, footer] = await Promise.all([
		readFile(legalUrl, "utf8"),
		readFile(routerUrl, "utf8"),
		readFile(footerUrl, "utf8"),
	]);
	assert.match(legal, /Règles de la communauté/);
	assert.match(legal, /Bots, automatisation & exploitation de failles/);
	assert.match(legal, /Marché, combats & jeu équitable/);
	assert.match(legal, /Protection anti-bot & captcha/);
	assert.match(legal, /Captcha local anti-bot/);
	assert.match(router, /path: "\/community-rules"/);
	assert.match(footer, /to="\/community-rules"/);
});
