import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const shellUrl = new URL("../src/components/AppShell.tsx", import.meta.url);
const routerUrl = new URL("../src/router.tsx", import.meta.url);
const friendsUrl = new URL("../src/pages/FriendsPage.tsx", import.meta.url);
const notificationsUrl = new URL("../src/components/NotificationCenter.tsx", import.meta.url);
const showcaseUrl = new URL("../src/components/ProfileShowcaseEditor.tsx", import.meta.url);
const socialCssUrl = new URL("../src/social.css", import.meta.url);

test("friends is a first-class central navigation route", async () => {
	const [shell, router] = await Promise.all([readFile(shellUrl, "utf8"), readFile(routerUrl, "utf8")]);
	assert.match(shell, /\["\/friends", "Amis", Handshake\]/);
	assert.match(shell, /primaryRoutes[\s\S]*?"\/friends"/);
	assert.match(shell, /<NotificationCenter \/>/);
	assert.match(router, /path: "\/friends"/);
	assert.match(router, /path: "\/friends\/\$userId"/);
});

test("notification center consumes realtime events and keeps read notifications in history", async () => {
	const source = await readFile(notificationsUrl, "utf8");
	assert.match(source, /io\(SOCKET_URL, \{ withCredentials: true \}\)/);
	assert.match(source, /notification:new/);
	assert.match(source, /notification-badge/);
	assert.match(source, /\/notifications\/read-all/);
	assert.match(source, /refetchInterval: 30_000/);
	assert.match(source, /useState<NotificationFilter>\("all"\)/);
	assert.match(source, /filter === "unread" \? notifications\.filter/);
	assert.match(source, /notification-item read/);
	assert.match(source, /Les notifications lues restent dans votre historique/);
});

test("trade UI preserves the two-step confirmation and player receipts", async () => {
	const source = await readFile(friendsUrl, "utf8");
	assert.match(source, /PENDING_RECIPIENT/);
	assert.match(source, /PENDING_FINAL_CONFIRMATION/);
	assert.match(source, /\/trades\/\$\{trade\.id\}\/confirm/);
	assert.match(source, /Confirmer définitivement/);
	assert.match(source, /Reçu d’échange conservé/);
	assert.match(source, /\/admin\/trades/);
});

test("profile showcase is manually ordered and capped at five cards", async () => {
	const source = await readFile(showcaseUrl, "utf8");
	assert.match(source, /current\.length >= 5/);
	assert.match(source, /ArrowUp/);
	assert.match(source, /ArrowDown/);
	assert.match(source, /cardInstanceIds: selected\.map/);
	assert.match(source, /\/showcase/);
});

test("social UI has responsive dedicated surfaces", async () => {
	const css = await readFile(socialCssUrl, "utf8");
	assert.match(css, /\.notification-popover/);
	assert.match(css, /\.atlas-actions \.notification-trigger/);
	assert.match(css, /\.notification-item\.read/);
	assert.match(css, /background: #f5b84e/);
	assert.match(css, /\.friends-grid/);
	assert.match(css, /\.trade-contract/);
	assert.match(css, /\.friend-showcase-row/);
	assert.match(css, /@media \(max-width: 680px\)/);
});
