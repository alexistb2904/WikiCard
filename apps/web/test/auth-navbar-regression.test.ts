import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const loginUrl = new URL("../src/pages/LoginPage.tsx", import.meta.url);
const shellUrl = new URL("../src/components/AppShell.tsx", import.meta.url);
const navbarCssUrl = new URL("../src/styles/shell.css", import.meta.url);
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

test("consolidated shell CSS loads after social styles and has responsive HUD rules", async () => {
	const [main, css] = await Promise.all([readFile(mainUrl, "utf8"), readFile(navbarCssUrl, "utf8")]);
	assert.match(main, /social-rework\.css";\s*import "\.\/navbar-fix\.css";/);
	assert.match(css, /\.atlas-player-link/);
	assert.match(css, /@media \(max-width: 1130px\)/);
	assert.match(css, /\.atlas-account > \.atlas-wallet[\s\S]*?display: none/);
});
