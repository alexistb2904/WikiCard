import assert from "node:assert/strict";
import test from "node:test";
import { arenaRulesForTurn, arenaWinner, autoplayArenaAction, resolveArenaTurn, validateArenaAction, type ArenaCard } from "./arena-engine.ts";

const a: ArenaCard = { id: "a", attack: 100, defense: 20, power: 30 };
const b: ArenaCard = { id: "b", attack: 80, defense: 40, power: 50 };
const c: ArenaCard = { id: "c", attack: 20, defense: 90, power: 60 };

test("zone stats rotate predictably and preview the next turn", () => {
	assert.deepEqual(arenaRulesForTurn(1), { LEFT: "attack", CENTER: "defense", RIGHT: "power" });
	assert.deepEqual(arenaRulesForTurn(2), { LEFT: "power", CENTER: "attack", RIGHT: "defense" });
});

test("played cards remain on their zones and score every turn", () => {
	const one = resolveArenaTurn({ turn: 1, players: ["first", "second"], board: [], actions: [
		{ playerId: "first", card: a, zone: "LEFT" }, { playerId: "second", card: b, zone: "RIGHT" },
	] });
	assert.deepEqual(one.points, { first: 1, second: 1 });
	const two = resolveArenaTurn({ turn: 2, players: ["first", "second"], board: one.board, actions: [
		{ playerId: "first", card: c, zone: "LEFT" }, { playerId: "second", card: c, zone: "CENTER" },
	] });
	assert.equal(two.board.length, 4);
	assert.equal(two.zones.LEFT.values.first, 90);
	assert.deepEqual(two.points, { first: 1, second: 2 });
});

test("boost applies only during the current turn and never mutates the board", () => {
	const one = resolveArenaTurn({ turn: 1, players: ["first", "second"], board: [], actions: [
		{ playerId: "first", card: a, zone: "LEFT", focus: { type: "BOOST" } },
		{ playerId: "second", card: a, zone: "LEFT" },
	] });
	assert.deepEqual(one.zones.LEFT.values, { first: 120, second: 100 });
	const two = resolveArenaTurn({ turn: 2, players: ["first", "second"], board: one.board, actions: [
		{ playerId: "first", card: b, zone: "RIGHT" }, { playerId: "second", card: b, zone: "RIGHT" },
	] });
	assert.equal(two.zones.LEFT.values.first, two.zones.LEFT.values.second);
});

test("move accepts only own older card into adjacent zone", () => {
	const board = [{ playerId: "first", card: a, zone: "LEFT" as const, playedTurn: 1 }];
	const action = { playerId: "first", card: b, zone: "RIGHT" as const, focus: { type: "MOVE" as const, cardId: "a", to: "CENTER" as const } };
	assert.equal(validateArenaAction({ turn: 2, action, board, availableCards: [b], focus: 1 }), null);
	assert.match(validateArenaAction({ turn: 2, action: { ...action, focus: { ...action.focus, to: "RIGHT" as const } }, board, availableCards: [b], focus: 1 })!, /adjacent/i);
	assert.match(validateArenaAction({ turn: 2, action: { ...action, playerId: "second" }, board, availableCards: [b], focus: 1 })!, /own/i);
	assert.match(validateArenaAction({ turn: 2, action, board, availableCards: [b], focus: 0 })!, /focus/i);
	const result = resolveArenaTurn({ turn: 2, players: ["first", "second"], board, actions: [action, { playerId: "second", card: c, zone: "LEFT" }] });
	assert.equal(result.board.find((entry) => entry.card.id === "a")?.zone, "CENTER");
});

test("invalid and previously played cards are rejected", () => {
	const action = { playerId: "first", card: a, zone: "LEFT" as const };
	assert.match(validateArenaAction({ turn: 2, action, board: [], availableCards: [b], focus: 3 })!, /deck/i);
	assert.match(validateArenaAction({ turn: 2, action, board: [{ ...action, playedTurn: 1 }], availableCards: [a], focus: 3 })!, /played/i);
	assert.match(validateArenaAction({ turn: 2, action: { ...action, zone: "UP" as any }, board: [], availableCards: [a], focus: 3 })!, /zone/i);
});

test("autoplay picks a legal card and zone without focus", () => {
	const result = autoplayArenaAction("first", [b, a], [{ playerId: "first", card: b, zone: "LEFT", playedTurn: 1 }]);
	assert.deepEqual(result, { playerId: "first", card: a, zone: "CENTER" });
});

test("winner tie breaks by zones then winning values, then draws", () => {
	assert.equal(arenaWinner({ first: 5, second: 5 }, { first: 7, second: 6 }, { first: 20, second: 30 }), "first");
	assert.equal(arenaWinner({ first: 5, second: 5 }, { first: 7, second: 7 }, { first: 20, second: 30 }), "second");
	assert.equal(arenaWinner({ first: 5, second: 5 }, { first: 7, second: 7 }, { first: 20, second: 20 }), null);
});
