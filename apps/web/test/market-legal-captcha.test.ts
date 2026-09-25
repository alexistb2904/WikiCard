import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const marketUrl = new URL("../src/pages/MarketPage.tsx", import.meta.url);
const marketCssUrl = new URL("../src/market-grid-fix.css", import.meta.url);
const loginUrl = new URL("../src/pages/LoginPage.tsx", import.meta.url);
const authCssUrl = new URL("../src/auth-landing.css", import.meta.url);
const legalUrl = new URL("../src/pages/LegalPage.tsx", import.meta.url);
const routerUrl = new URL("../src/router.tsx", import.meta.url);
const footerUrl = new URL("../src/components/SiteFooter.tsx", import.meta.url);
const publicProfileUrl = new URL("../src/pages/PublicProfilePage.tsx", import.meta.url);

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


test("market cards open details and sellers link to public profiles", async () => {
	const [market, router, profile] = await Promise.all([
		readFile(marketUrl, "utf8"),
		readFile(routerUrl, "utf8"),
		readFile(publicProfileUrl, "utf8"),
	]);
	assert.match(market, /setDetailCard\(auction\.cardInstance\.definition\)/);
	assert.match(market, /className="card-detail-modal market-card-detail-modal"/);
	assert.match(market, /to="\/user\/\$username"/);
	assert.match(market, /className="auction-seller-link"/);
	assert.match(router, /path: "\/user\/\$username"/);
	assert.match(profile, /api<PublicPlayer>\(\`\/user\/\$\{encodeURIComponent\(username\)\}\`\)/);
});

test("market compact cards keep fixed readable typography instead of viewport-sized text", async () => {
	const css = await readFile(marketCssUrl, "utf8");
	assert.match(css, /\.auction-lot-card > \.wiki-card\.compact \.card-copy h3[\s\S]*?font-size:\s*13px/i);
	assert.match(css, /\.auction-lot-card > \.wiki-card\.compact \.rarity-pill[\s\S]*?font-size:\s*7px/i);
	assert.match(css, /\.auction-card-open-hint/);
	assert.match(css, /\.auction-seller-link/);
});

test("market mobile lots use a compact two-column layout with restrained actions", async () => {
	const css = await readFile(marketCssUrl, "utf8");
	const mobile = css.slice(css.lastIndexOf("Mobile auction board — compact game-market layout"));
	assert.match(mobile, /@media \(max-width: 620px\)/);
	assert.match(mobile, /grid-template-columns:\s*clamp\(108px, 31vw, 122px\) minmax\(0, 1fr\)/);
	assert.match(mobile, /\.auction-lot-number\s*\{[\s\S]*?display:\s*none/);
	assert.match(mobile, /\.auction-lot \.auction-bid\s*\{[\s\S]*?height:\s*42px/);
	assert.match(mobile, /\.auction-lot-stats > div:first-child\s*\{[\s\S]*?grid-column:\s*1 \/ -1/);
});

test("desktop market uses two unclipped auction columns with compact actions", async () => {
	const css = await readFile(marketCssUrl, "utf8");
	const responsive = css.slice(css.lastIndexOf("Auction cards — clean responsive layout"));
	assert.match(responsive, /@media \(min-width: 861px\)/);
	assert.match(responsive, /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
	assert.match(responsive, /\.auction-lot\s*\{[\s\S]*?grid-template-columns:\s*142px minmax\(0, 1fr\)/);
	assert.match(responsive, /\.auction-lot-number\s*\{[\s\S]*?display:\s*none/);
	assert.match(responsive, /\.auction-lot \.auction-bid\s*\{[\s\S]*?height:\s*38px/);
	assert.match(responsive, /\.auction-lot-stats\s*\{[\s\S]*?minmax\(104px, \.9fr\)/);
});

test("desktop auction footer preserves seller profile beside a non-stretching CTA", async () => {
	const css = await readFile(marketCssUrl, "utf8");
	const footer = css.slice(css.lastIndexOf("Seller identity must never be swallowed"));
	assert.match(footer, /grid-template-columns:\s*minmax\(0, 1fr\) auto/);
	assert.match(footer, /\.auction-seller-link\s*\{[\s\S]*?width:\s*fit-content/);
	assert.match(footer, /\.auction-lot \.auction-bid\s*\{[\s\S]*?width:\s*auto/);
	assert.match(footer, /max-width:\s*180px/);
});

test("password authentication includes local captcha, honeypot and adult confirmation", async () => {
	const login = await readFile(loginUrl, "utf8");
	assert.match(login, /\/auth\/captcha\?purpose=/);
	assert.match(login, /captchaAnswer/);
	assert.match(login, /auth-honeypot/);
	assert.match(login, /Je confirme avoir au moins 18 ans/);
	assert.match(login, /community-rules/);
});


test("auth UI only renders enabled OAuth providers and keeps a compact captcha", async () => {
	const [login, css] = await Promise.all([readFile(loginUrl, "utf8"), readFile(authCssUrl, "utf8")]);
	assert.match(login, /\/auth\/providers/);
	assert.match(login, /providers\.data\?\.google\.enabled === true/);
	assert.match(login, /providers\.data\?\.discord\.enabled === true/);
	assert.match(login, /\{googleEnabled && \(/);
	assert.match(login, /\{discordEnabled && \(/);
	assert.doesNotMatch(login, /<small>Non configuré<\/small>/);
	assert.match(login, /continueWithOAuth/);
	assert.match(login, /landing-captcha-challenge/);
	assert.match(login, /placeholder="Code"/);
	assert.match(css, /\.landing-oauth-button/);
	assert.match(css, /\.landing-captcha-challenge/);
	assert.match(css, /background:\s*#0f211d|#0f211d/);
});

test("login hero launches the real five-card demo opening without a separate demo section", async () => {
	const [login, css] = await Promise.all([readFile(loginUrl, "utf8"), readFile(authCssUrl, "utf8")]);
	assert.match(login, /api<DemoPackPayload>\("\/public\/demo-pack"\)/);
	assert.match(login, /refetchInterval:\s*60 \* 60_000/);
	assert.match(login, /demoPack\.data\?\.cards\.length === 5/);
	assert.match(login, /toDemoOpening/);
	assert.match(login, /<WikiCard card=\{demoOpening\.cards\[0\]!\.definition\}/);
	assert.match(login, /landing-hero-demo-card-shell/);
	assert.match(login, /Ouvrir un pack d’exemple/);
	assert.match(login, /setDemoOpeningVisible\(true\)/);
	assert.match(login, /<PackOpening/);
	assert.match(login, /demoMode/);
	assert.match(login, /onCreateAccount/);
	assert.doesNotMatch(login, /Tu veux essayer/);
	assert.doesNotMatch(login, /un opening \?/);
	assert.doesNotMatch(login, /landing-pack-demo-real/);
	assert.doesNotMatch(login, /<PackVisual/);
	assert.doesNotMatch(login, /ACCÈS AU JEU/);
	assert.doesNotMatch(login, /L’ENCYCLOPÉDIE DEVIENT UN JEU DE CARTES/);
	assert.doesNotMatch(login, /setDemoPackRun/);
	assert.match(css, /\.landing-hero-demo-card-shell/);
	assert.match(css, /\.landing-hero-demo-action/);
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
	assert.match(legal, /Connexion avec Google ou Discord/);
	assert.match(router, /path: "\/community-rules"/);
	assert.match(footer, /to="\/community-rules"/);
	assert.match(footer, /site-footer-discreet-link/);
});
