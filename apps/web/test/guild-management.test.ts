import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const guildsUrl = new URL("../src/pages/GuildsPage.tsx", import.meta.url);
const socialCssUrl = new URL("../src/styles/social.css", import.meta.url);

test("guild member profile shows the public showcase and opens shared card details", async () => {
	const source = await readFile(guildsUrl, "utf8");
	assert.match(source, /showcase:\s*Array</);
	assert.match(source, /publicProfile\.data\.showcase/);
	assert.match(source, /guild-member-showcase/);
	assert.match(source, /setDetailCard\(slot\.cardInstance\.definition\)/);
});

test("guild invitations use the dedicated compact invitation UI", async () => {
	const [source, css] = await Promise.all([readFile(guildsUrl, "utf8"), readFile(socialCssUrl, "utf8")]);
	assert.match(source, /guild-invite-card/);
	assert.match(source, /guild-invite-actions/);
	assert.match(source, /guild-invite-emblem/);
	assert.match(css, /\.guild-invite-card/);
	assert.match(css, /\.guild-invite-actions/);
});

test("guild owner UI exposes kick, ownership transfer and dissolve behind confirmations", async () => {
	const source = await readFile(guildsUrl, "utf8");
	assert.match(source, /type GuildConfirmAction/);
	assert.match(source, /\/members\/\$\{memberId\}/);
	assert.match(source, /\/owner/);
	assert.match(source, /method: "DELETE"/);
	assert.match(source, /Nommer chef/);
	assert.match(source, /Dissoudre la guilde/);
	assert.match(source, /confirmAction/);
});
