import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const shellUrl = new URL("../src/components/AppShell.tsx", import.meta.url);
const routerUrl = new URL("../src/router.tsx", import.meta.url);
const friendsUrl = new URL("../src/pages/FriendsPage.tsx", import.meta.url);
const notificationsUrl = new URL("../src/components/NotificationCenter.tsx", import.meta.url);
const showcaseUrl = new URL("../src/components/ProfileShowcaseEditor.tsx", import.meta.url);
const socialCssUrl = new URL("../src/styles/social.css", import.meta.url);

test("friends is a first-class central navigation route", async () => {
	const [shell, router] = await Promise.all([readFile(shellUrl, "utf8"), readFile(routerUrl, "utf8")]);
	assert.match(shell, /\["\/friends", "Amis", Handshake\]/);
	assert.match(shell, /primaryRoutes[\s\S]*?"\/friends"/);
	assert.match(shell, /<NotificationCenter \/>/);
	assert.match(router, /path: "\/friends"/);
	assert.match(router, /path: "\/friends\/\$userId"/);
});

test("notification center consumes viewed notifications and uses the shared realtime socket", async () => {
	const source = await readFile(notificationsUrl, "utf8");
	assert.match(source, /getRealtimeSocket/);
	assert.match(source, /notification:new/);
	assert.match(source, /notification-badge/);
	assert.match(source, /\/notifications\/read-all/);
	assert.match(source, /refetchInterval: BACKGROUND_RESYNC_MS/);
	assert.doesNotMatch(source, /\/notifications\/unread-count/);
	assert.doesNotMatch(source, /socket\.disconnect\(\)/);
	assert.match(source, /consumeNotification/);
	assert.match(source, /current\.filter\(\(notification\) => notification\.id !== id\)/);
	assert.match(source, /createPortal\(popover, document\.body\)/);
	assert.match(source, /Les notifications consultées sont supprimées/);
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


test("social surfaces use the current arcade design system without legacy violet accents", async () => {
	const css = await readFile(socialCssUrl, "utf8");
	const socialSection = css.slice(css.indexOf(".social-page,\n.friend-profile-page"));
	assert.ok(socialSection.length > 0);
	assert.doesNotMatch(socialSection, /#8b5cf6|#9d78ff|#ff72b4|#5ee7ff|#d7c7ff|#cdbbff|#c8b7fa/i);
	assert.doesNotMatch(socialSection, /rgba\(139,\s*92,\s*246|rgba\(94,\s*231,\s*255|rgba\(255,\s*94,\s*168/i);
	assert.match(socialSection, /--social-surface: var\(--arcade-surface\)/);
	assert.match(socialSection, /background:\s*var\(--arcade-cream\)/);
	assert.match(socialSection, /color:\s*var\(--arcade-gold\)/);
	assert.match(socialSection, /box-shadow:\s*var\(--arcade-depth-soft\)/);
});


test("friends page exposes a minimal seven-day chat", async () => {
	const [source, css] = await Promise.all([readFile(friendsUrl, "utf8"), readFile(socialCssUrl, "utf8")]);
	assert.match(source, /\/friends\/\$\{chatTarget!\.id\}\/messages/);
	assert.match(source, /Messages éphémères · 7 jours/);
	assert.match(source, /Retirer cet ami efface aussi la conversation/);
	assert.match(source, /maxLength=\{500\}/);
	assert.match(source, /MessageCircle/);
	assert.match(css, /\.friend-chat-log/);
	assert.match(css, /\.friend-message\.mine/);
});

test("trade UI supports optional messages on proposals and responses", async () => {
	const source = await readFile(friendsUrl, "utf8");
	assert.match(source, /message: tradeMessage\.trim\(\) \|\| undefined/);
	assert.match(source, /message: responseMessage\.trim\(\) \|\| undefined/);
	assert.match(source, /Message avec la demande/);
	assert.match(source, /Message avec votre réponse/);
	assert.match(source, /trade\.initiatorMessage/);
	assert.match(source, /trade\.recipientMessage/);
});
