import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const sharedUrl = new URL("../src/components/CardDetailModal.tsx", import.meta.url);
const collectionUrl = new URL("../src/pages/CollectionPage.tsx", import.meta.url);
const marketUrl = new URL("../src/pages/MarketPage.tsx", import.meta.url);
const friendsUrl = new URL("../src/pages/FriendsPage.tsx", import.meta.url);
const battleDetailUrl = new URL("../src/pages/BattleDetailPage.tsx", import.meta.url);
const guildsUrl = new URL("../src/pages/GuildsPage.tsx", import.meta.url);
const showcaseUrl = new URL("../src/components/ProfileShowcaseEditor.tsx", import.meta.url);
const publicProfileUrl = new URL("../src/pages/PublicProfilePage.tsx", import.meta.url);

test("card details are rendered by one shared modal component", async () => {
	const [shared, collection, market] = await Promise.all([
		readFile(sharedUrl, "utf8"),
		readFile(collectionUrl, "utf8"),
		readFile(marketUrl, "utf8"),
	]);

	assert.match(shared, /export function CardDetailModal/);
	assert.match(shared, /className=.*card-detail-modal/);
	assert.match(shared, /card-player-stats/);
	assert.match(shared, /Provenance & droits/);
	assert.match(collection, /<CardDetailModal[\s\S]*card=\{selected\}/);
	assert.match(market, /<CardDetailModal[\s\S]*card=\{detailCard\}/);
	assert.doesNotMatch(collection, /className="card-detail player-card-detail"/);
	assert.doesNotMatch(market, /className="card-detail player-card-detail"/);
});

test("player showcases and collections open the shared card detail modal", async () => {
	const [friends, battleDetail, guilds, showcase, publicProfile] = await Promise.all([
		readFile(friendsUrl, "utf8"),
		readFile(battleDetailUrl, "utf8"),
		readFile(guildsUrl, "utf8"),
		readFile(showcaseUrl, "utf8"),
		readFile(publicProfileUrl, "utf8"),
	]);

	for (const source of [friends, battleDetail, guilds, showcase, publicProfile]) {
		assert.match(source, /CardDetailModal/);
		assert.match(source, /setDetailCard/);
	}

	assert.match(friends, /profile\.showcase[\s\S]*onClick=\{\(\) => setDetailCard\(slot\.cardInstance\.definition\)\}/);
	assert.match(friends, /profile\.collection\.items[\s\S]*onClick=\{\(\) => setDetailCard\(card\)\}/);
	assert.match(battleDetail, /onClick=\{\(\) => setDetailCard\(slot\.cardInstance\.definition\)\}/);
	assert.match(guilds, /memberDetail\.data\.cards\.items[\s\S]*onClick=\{\(\) => setDetailCard\(card\.definition\)\}/);
	assert.match(showcase, /onClick=\{\(\) => setDetailCard\(slot\.cardInstance\.definition\)\}/);
	assert.match(publicProfile, /player\.showcase[\s\S]*onClick=\{\(\) => setDetailCard\(slot\.cardInstance\.definition\)\}/);
});


test("collection does not pass an explicitly undefined optional ownedCount", async () => {
	const collection = await readFile(collectionUrl, "utf8");
	assert.doesNotMatch(collection, /ownedCount=\{selected\?\._count\?\.instances\}/);
});


test("shared card detail API does not keep an unused ownedCount override", async () => {
	const shared = await readFile(sharedUrl, "utf8");
	assert.doesNotMatch(shared, /ownedCount\??:/);
	assert.match(shared, /card\?\._count\?\.instances/);
});

test("guild member modal yields while a card detail modal is open", async () => {
	const guilds = await readFile(guildsUrl, "utf8");
	assert.match(guilds, /open=\{Boolean\(selectedMember\) && !detailCard\}/);
});


test("owned collection exposes the shared recycle action with a server preview", async () => {
	const [shared, collection] = await Promise.all([readFile(sharedUrl, "utf8"), readFile(collectionUrl, "utf8")]);
	assert.match(shared, /actions\?: ReactNode/);
	assert.match(shared, /\{actions\}/);
	assert.match(collection, /\/collection\/recycle-preview\/\$\{card\.id\}/);
	assert.match(collection, /card-detail-recycle-action/);
	assert.match(collection, /"idempotency-key": target\.key/);
	assert.match(collection, /Cette action est irréversible/);
});
