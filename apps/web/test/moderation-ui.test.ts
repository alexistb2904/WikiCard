import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const reportUrl = new URL("../src/components/ReportAction.tsx", import.meta.url);
const friendsUrl = new URL("../src/pages/FriendsPage.tsx", import.meta.url);
const cardModalUrl = new URL("../src/components/CardDetailModal.tsx", import.meta.url);
const publicProfileUrl = new URL("../src/pages/PublicProfilePage.tsx", import.meta.url);
const adminUrl = new URL("../src/components/AdminModerationPanel.tsx", import.meta.url);
const loginUrl = new URL("../src/pages/LoginPage.tsx", import.meta.url);

test("shared report action posts structured reports with optional context", async () => {
	const source = await readFile(reportUrl, "utf8");
	assert.match(source, /targetType: ReportTargetType/);
	assert.match(source, /await api\("\/reports"/);
	assert.match(source, /HATE/);
	assert.match(source, /IMPERSONATION/);
	assert.match(source, /maxLength=\{1200\}/);
	assert.match(source, /durée maximale de 24 h/);
});

test("cards and public profiles expose discreet report actions", async () => {
	const [card, profile] = await Promise.all([readFile(cardModalUrl, "utf8"), readFile(publicProfileUrl, "utf8")]);
	assert.match(card, /ReportAction targetType="CARD"/);
	assert.match(profile, /ReportAction targetType="PROFILE"/);
});

test("friend messages warn about external origins and received messages can be reported", async () => {
	const source = await readFile(friendsUrl, "utf8");
	assert.match(source, /new URL\(candidate\)\.origin !== window\.location\.origin/);
	assert.match(source, /external-link-warning/);
	assert.match(source, /targetType="MESSAGE"/);
	assert.match(source, /!mine && <ReportAction/);
	assert.match(source, /ReportAction targetType="PROFILE"/);
});

test("admin moderation workspace stays paginated and lazy-loads evidence", async () => {
	const source = await readFile(adminUrl, "utf8");
	assert.match(source, /limit: "50"/);
	assert.match(source, /\/admin\/reports\/\$\{selectedId\}/);
	assert.match(source, /refetchInterval: status === "OPEN" \|\| status === "IN_REVIEW" \? 15_000 : false/);
	assert.match(source, /reset-showcase/);
	assert.match(source, /\/admin\/messages\//);
	assert.match(source, /Ouvrir et modifier la carte/);
});

test("login no longer injects captcha SVG as raw HTML", async () => {
	const source = await readFile(loginUrl, "utf8");
	assert.doesNotMatch(source, /dangerouslySetInnerHTML/);
	assert.match(source, /data:image\/svg\+xml/);
});
