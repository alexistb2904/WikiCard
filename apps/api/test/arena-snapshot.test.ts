import assert from "node:assert/strict";
import test from "node:test";
import { buildArenaSnapshot, arenaPlayerView } from "../src/services/arena-state.ts";

const actions = [
	{ userId: "alice", cardInstanceId: "private-alice", zone: "LEFT", focusType: "BOOST" },
	{ userId: "bob", cardInstanceId: "private-bob", zone: "RIGHT", focusType: null },
];

test("an opponent's sealed card, zone and focus are absent from the snapshot", () => {
	const snapshot = buildArenaSnapshot({ viewerId: "alice", opponentId: "bob", turn: 1, deadline: new Date(1000), actions, scoutUsed: false, board: [], scores: { alice: 0, bob: 0 }, focus: 2 });
	assert.equal(snapshot.opponentReady, true);
	assert.equal(snapshot.ownAction?.cardInstanceId, "private-alice");
	assert.equal(snapshot.scoutZone, null);
	assert.doesNotMatch(JSON.stringify(snapshot), /private-bob|RIGHT|focusType.*null/);
});

test("Scout reveals only the opponent's zone to the viewer who spent Focus", () => {
	const snapshot = buildArenaSnapshot({ viewerId: "alice", opponentId: "bob", turn: 1, deadline: new Date(1000), actions, scoutUsed: true, board: [], scores: { alice: 0, bob: 0 }, focus: 2 });
	assert.equal(snapshot.scoutZone, "RIGHT");
	assert.doesNotMatch(JSON.stringify(snapshot), /private-bob/);
});

test("before the opponent locks a choice Scout cannot reveal a zone", () => {
	const snapshot = buildArenaSnapshot({ viewerId: "alice", opponentId: "bob", turn: 1, deadline: new Date(1000), actions: actions.slice(0, 1), scoutUsed: true, board: [], scores: { alice: 0, bob: 0 }, focus: 2 });
	assert.equal(snapshot.opponentReady, false);
	assert.equal(snapshot.scoutZone, null);
});

test("player projection never exposes an opponent's deck or pending Focus", () => {
	const player = { id: "p2", userId: "bob", deckId: "secret-deck", arenaDeck: [{ id: "hidden-card" }], focus: 1, afkStreak: 0 };
	const opponentView = arenaPlayerView(player, "alice", null);
	assert.deepEqual(opponentView, { id: "p2", userId: "bob", deck: null });
	assert.doesNotMatch(JSON.stringify(opponentView), /hidden-card|secret-deck|focus/i);
	const ownView = arenaPlayerView(player, "bob", { cards: ["own-card"] });
	assert.equal(ownView.focus, 1);
	assert.deepEqual(ownView.deck, { cards: ["own-card"] });
});
