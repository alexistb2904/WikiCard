import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const loginUrl = new URL("../src/pages/LoginPage.tsx", import.meta.url);
const shellUrl = new URL("../src/components/AppShell.tsx", import.meta.url);
const navbarCssUrl = new URL("../src/styles/shell.css", import.meta.url);
const themeUrl = new URL("../src/styles/theme.css", import.meta.url);
const mainUrl = new URL("../src/main.tsx", import.meta.url);
const routerUrl = new URL("../src/router.tsx", import.meta.url);

test("landing redirects an already authenticated session directly to play", async () => {
	const source = await readFile(routerUrl, "utf8");
	assert.match(source, /async function redirectAuthenticatedSession/);
	assert.match(source, /queryKey: \["me"\][\s\S]*?api\("\/me"\)/);
	assert.match(source, /redirect\(\{ to: "\/play" \}\)/);
	assert.match(source, /catch \{[\s\S]*?return;[\s\S]*?redirect\(\{ to: "\/play" \}\)/);
	assert.match(source, /path: "\/"[\s\S]*?beforeLoad: async \(\{ context \}\) => redirectAuthenticatedSession\(context\)/);
	assert.match(source, /path: "\/login"[\s\S]*?await redirectAuthenticatedSession\(context\)[\s\S]*?redirect\(\{ to: "\/" \}\)/);
});

test("passkey login enters the authenticated game after verification", async () => {
	const source = await readFile(loginUrl, "utf8");
	assert.match(source, /startAuthentication\(\{ optionsJSON: options \}\)/);
	assert.match(source, /\/auth\/passkey\/verify/);
	assert.match(source, /navigate\(\{ to: "\/play", replace: true \}\)/);
	assert.doesNotMatch(source, /\/auth\/passkey\/verify[\s\S]{0,600}navigate\(\{ to: "\/" \}\)/);
	assert.match(source, /passkeyPending/);
});

test("desktop account navbar uses the player identity itself as the profile link", async () => {
	const source = await readFile(shellUrl, "utf8");
	assert.match(source, /to="\/profile"[\s\S]{0,160}className="atlas-player atlas-player-link"/);
	assert.match(source, /me\?\.avatarUrl \? <img/);
	assert.match(source, /aria-expanded=\{audioOpen\}/);
	assert.match(source, /title="Déconnexion"/);
});

test("consolidated shell and theme CSS load in stable override order", async () => {
	const [main, shell, theme] = await Promise.all([readFile(mainUrl, "utf8"), readFile(navbarCssUrl, "utf8"), readFile(themeUrl, "utf8")]);
	assert.match(main, /import "\.\/styles\/social\.css";[\s\S]*?import "\.\/styles\/shell\.css";[\s\S]*?import "\.\/styles\/responsive\.css";[\s\S]*?import "\.\/styles\/theme\.css";/);
	assert.match(shell, /\.atlas-player-link/);
	assert.match(shell, /@media \(max-width: 1130px\)/);
	assert.match(shell, /\.atlas-account > \.atlas-wallet[\s\S]*?display: none/);
	assert.match(theme, /\.atlas-topbar\s*\{[\s\S]*?width:\s*min\(1440px,[\s\S]*?border-radius:\s*18px/);
	assert.match(theme, /\.atlas-brand,[\s\S]*?\.atlas-account\s*\{[\s\S]*?background:\s*transparent/);
});

test("collection toolbar keeps one compact control surface across breakpoints", async () => {
	const theme = await readFile(themeUrl, "utf8");
	assert.match(theme, /\.collection-page \.collection-toolbar\s*\{[\s\S]*?display:\s*grid;[\s\S]*?grid-template-columns:/);
	assert.match(theme, /\.collection-page \.collection-search input\s*\{[\s\S]*?border:\s*0;[\s\S]*?background:\s*transparent !important/);
	assert.match(theme, /\.collection-page \.catalog-select select\s*\{[\s\S]*?border:\s*0;[\s\S]*?background:\s*transparent/);
	assert.match(theme, /@media \(max-width: 640px\)[\s\S]*?\.collection-page \.collection-toolbar\s*\{[\s\S]*?grid-template-columns:\s*repeat\(2,/);
	assert.match(theme, /@media \(max-width: 460px\)[\s\S]*?\.collection-page \.collection-toolbar\s*\{[\s\S]*?grid-template-columns:\s*minmax\(0, 1fr\)/);
});
