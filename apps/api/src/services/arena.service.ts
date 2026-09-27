import type { Prisma } from "../../generated/prisma/client.js";
import {
	ARENA_ENGINE_VERSION, ARENA_START_FOCUS, ARENA_TURN_MS, ARENA_TURNS, ARENA_ZONES,
	arenaRulesForTurn, arenaWinner, autoplayArenaAction, resolveArenaTurn, validateArenaAction,
	type ArenaAction, type ArenaCard, type ArenaFocus, type ArenaPlacement, type ArenaZone,
} from "@wikicard/shared";
import { prisma } from "../lib/prisma.js";
import { emitToBattle } from "../lib/realtime.js";
import { getBattleQueue } from "../lib/queues.js";
import { buildArenaSnapshot } from "./arena-state.js";
import { levelFromXp } from "@wikicard/shared";
import { recordGameEvent } from "./quest.service.js";
import { recordGuildBattleWin } from "./guild-competition.service.js";
import { createNotification } from "./notification.service.js";

type ArenaDecision = { cardInstanceId: string; zone: ArenaZone; focus?: ArenaFocus | null };
type ArenaDeck = ArenaCard[];
type Tx = Prisma.TransactionClient;

function fail(message: string, statusCode = 409): never {
	throw Object.assign(new Error(message), { statusCode });
}

function deckSnapshot(value: Prisma.JsonValue | null): ArenaDeck {
	if (!Array.isArray(value)) return [];
	return value.flatMap((card) => {
		if (typeof card !== "object" || card === null || Array.isArray(card) || typeof card.id !== "string" || typeof card.attack !== "number" || typeof card.defense !== "number" || typeof card.power !== "number") return [];
		return [{ id: card.id, attack: card.attack, defense: card.defense, power: card.power }];
	});
}

export async function snapshotArenaDeck(tx: Tx, deckId: string): Promise<ArenaDeck> {
	const cards = await tx.deckCard.findMany({ where: { deckId }, orderBy: { slot: "asc" }, include: { cardInstance: { include: { definition: true } } } });
	if (cards.length !== 5) fail("Deck must contain five available cards");
	return cards.map(({ cardInstance }) => ({
		id: cardInstance.id,
		attack: cardInstance.definition.attack,
		defense: cardInstance.definition.defense,
		power: cardInstance.definition.power,
	}));
}

export async function scheduleArenaTurn(battleId: string, turn: number, deadline: Date) {
	await getBattleQueue().add("deadline", { battleId, turn }, {
		jobId: `arena-${battleId}-${turn}`,
		delay: Math.max(0, deadline.getTime() - Date.now()),
		removeOnComplete: { count: 1000 },
		attempts: 3,
		backoff: { type: "exponential", delay: 1000 },
	});
}

function priorBoard(turns: Array<{ result: Prisma.JsonValue }>): ArenaPlacement[] {
	const result = turns.at(-1)?.result;
	if (!result || typeof result !== "object" || Array.isArray(result)) return [];
	return Array.isArray(result.board) ? result.board as unknown as ArenaPlacement[] : [];
}

async function lockedBattle(tx: Tx, id: string) {
	await tx.$queryRaw`SELECT id FROM "Battle" WHERE id = ${id}::uuid FOR UPDATE`;
	return tx.battle.findUnique({ where: { id }, include: { players: true, turns: { orderBy: { turn: "asc" } } } });
}

export async function readyArenaBattle(input: { battleId: string; userId: string }) {
	const result = await prisma.$transaction(async (tx) => {
		const battle = await lockedBattle(tx, input.battleId);
		if (!battle || battle.status !== "ACTIVE" || battle.battleEngineVersion !== ARENA_ENGINE_VERSION) fail("Arena battle is not active");
		if (battle.challengerId !== input.userId && battle.opponentId !== input.userId) fail("Battle is private", 403);
		if (battle.turnDeadline || battle.currentTurn > 1 || battle.turns.length > 0) {
			return { started: Boolean(battle.turnDeadline), newlyStarted: false, deadline: battle.turnDeadline };
		}
		const player = battle.players.find((entry) => entry.userId === input.userId);
		if (!player) fail("Battle participant missing", 403);
		if (!player.arenaReadyAt) {
			await tx.battlePlayer.update({ where: { id: player.id }, data: { arenaReadyAt: new Date() } });
		}
		const readyCount = await tx.battlePlayer.count({ where: { battleId: battle.id, arenaReadyAt: { not: null } } });
		if (readyCount < 2) return { started: false, newlyStarted: false, deadline: null };
		const deadline = new Date(Date.now() + ARENA_TURN_MS);
		await tx.battle.update({ where: { id: battle.id }, data: { turnDeadline: deadline } });
		return { started: true, newlyStarted: true, deadline };
	});
	if (result.newlyStarted && result.deadline) await scheduleArenaTurn(input.battleId, 1, result.deadline).catch(() => undefined);
	emitToBattle(input.battleId, "battle:update", { status: result.started ? "TURN_START" : "BRIEFING_READY" });
	return { started: result.started, deadline: result.deadline?.toISOString() ?? null };
}

function fromRow(row: {
	userId: string; cardInstanceId: string; zone: string; focusType: string | null; moveCardInstanceId: string | null; moveTo: string | null;
}, deck: ArenaDeck): ArenaAction {
	const card = deck.find((entry) => entry.id === row.cardInstanceId);
	if (!card) fail("Battle deck snapshot is invalid");
	const focus: ArenaFocus | undefined = row.focusType === "BOOST" ? { type: "BOOST" }
		: row.focusType === "MOVE" && row.moveCardInstanceId && row.moveTo ? { type: "MOVE", cardId: row.moveCardInstanceId, to: row.moveTo as ArenaZone }
		: undefined;
	return { playerId: row.userId, card, zone: row.zone as ArenaZone, ...(focus ? { focus } : {}) };
}

async function resolveTurn(tx: Tx, battle: NonNullable<Awaited<ReturnType<typeof lockedBattle>>>, now: Date) {
	const firstId = battle.challengerId;
	const secondId = battle.opponentId;
	const players = [firstId, secondId] as [string, string];
	const board = priorBoard(battle.turns);
	const rows = await tx.battleArenaAction.findMany({ where: { battleId: battle.id, turn: battle.currentTurn } });
	const byUser = new Map(rows.map((row) => [row.userId, row]));
	for (const playerId of players) {
		if (byUser.has(playerId)) continue;
		const player = battle.players.find((entry) => entry.userId === playerId);
		if (!player) fail("Battle participant missing");
		const auto = autoplayArenaAction(playerId, deckSnapshot(player.arenaDeck), board);
		const row = await tx.battleArenaAction.create({ data: { battleId: battle.id, turn: battle.currentTurn, userId: playerId, cardInstanceId: auto.card.id, zone: auto.zone, automatic: true } });
		byUser.set(playerId, row);
		await tx.battlePlayer.update({ where: { id: player.id }, data: { afkStreak: { increment: 1 } } });
	}
	const actions = players.map((playerId) => fromRow(byUser.get(playerId)!, deckSnapshot(battle.players.find((entry) => entry.userId === playerId)!.arenaDeck))) as [ArenaAction, ArenaAction];
	const result = resolveArenaTurn({ turn: battle.currentTurn, players, board, actions });
	const scores = { [firstId]: battle.challengerScore + result.points[firstId]!, [secondId]: battle.opponentScore + result.points[secondId]! };
	const zoneWins = { [firstId]: 0, [secondId]: 0 };
	const winningValues = { [firstId]: 0, [secondId]: 0 };
	for (const turn of battle.turns) {
		const historic = turn.result as unknown as { zoneWins?: Record<string, number>; winningValues?: Record<string, number> };
		for (const playerId of players) {
			zoneWins[playerId] = zoneWins[playerId]! + (historic.zoneWins?.[playerId] ?? 0);
			winningValues[playerId] = winningValues[playerId]! + (historic.winningValues?.[playerId] ?? 0);
		}
	}
	for (const playerId of players) {
		zoneWins[playerId] = zoneWins[playerId]! + result.zoneWins[playerId]!;
		winningValues[playerId] = winningValues[playerId]! + result.winningValues[playerId]!;
	}
	const completed = battle.currentTurn === ARENA_TURNS;
	const winnerId = completed ? arenaWinner(scores, zoneWins, winningValues) : null;
	await tx.battleTurn.create({ data: {
		battleId: battle.id, turn: battle.currentTurn,
		actions: Object.fromEntries(actions.map((action) => [action.playerId, { cardInstanceId: action.card.id, zone: action.zone, focus: action.focus ?? null, automatic: byUser.get(action.playerId)!.automatic }])),
		result: { ...result, zoneWins, winningValues, scores, rules: arenaRulesForTurn(battle.currentTurn) } as unknown as Prisma.InputJsonValue,
	} });
	const nextDeadline = completed ? null : new Date((battle.turnDeadline && now >= battle.turnDeadline ? battle.turnDeadline.getTime() : now.getTime()) + ARENA_TURN_MS);
	await tx.battle.update({ where: { id: battle.id }, data: {
		challengerScore: scores[firstId]!, opponentScore: scores[secondId]!, currentTurn: battle.currentTurn + (completed ? 0 : 1), turnDeadline: nextDeadline,
		...(completed ? { status: "COMPLETED", winnerId, completedAt: now } : {}),
	} });
	if (winnerId) {
		const loserId = winnerId === firstId ? secondId : firstId;
		const [winner, loser] = await Promise.all([winnerId, loserId].map((userId) => tx.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, xp: true } })));
		for (const user of [winner, loser]) {
			if (!user) continue;
			const reward = user.id === winnerId ? 50 : 15;
			const xp = user.xp + reward;
			await tx.user.update({ where: { id: user.id }, data: { xp, level: levelFromXp(xp), ...(user.id === winnerId ? { wins: { increment: 1 } } : { losses: { increment: 1 } }) } });
		}
	}
	return { resolvedTurn: battle.currentTurn, completed, winnerId, nextDeadline, nextTurn: completed ? null : battle.currentTurn + 1 };
}

async function finishAfterCommit(battleId: string, outcome: Awaited<ReturnType<typeof resolveTurn>> | null, challengerId: string, opponentId: string) {
	if (!outcome) return;
	emitToBattle(battleId, "battle:update", { turn: outcome.resolvedTurn, status: outcome.completed ? "COMPLETED" : "RESOLVED" });
	if (outcome.nextDeadline && outcome.nextTurn) await scheduleArenaTurn(battleId, outcome.nextTurn, outcome.nextDeadline).catch(() => undefined);
	if (outcome.completed && outcome.winnerId) {
		const loserId = outcome.winnerId === challengerId ? opponentId : challengerId;
		await Promise.allSettled([
			recordGameEvent({ userId: outcome.winnerId, eventType: "BATTLE_WIN", idempotencyKey: `battle-win:${battleId}` }),
			recordGuildBattleWin({ winnerUserId: outcome.winnerId, loserUserId: loserId, battleId }),
			createNotification({ userId: outcome.winnerId, type: "BATTLE_RESULT", title: "Victoire", body: "Vous remportez le duel WikiCard Arena.", metadata: { battleId } }),
			createNotification({ userId: loserId, type: "BATTLE_RESULT", title: "Défaite", body: "Le duel WikiCard Arena est terminé.", metadata: { battleId } }),
		]);
	}
}

export async function submitArenaAction(input: { battleId: string; userId: string; turn: number; cardInstanceId: string; zone: ArenaZone; focus?: ArenaFocus | null }) {
	const result = await prisma.$transaction(async (tx) => {
		const battle = await lockedBattle(tx, input.battleId);
		// Check the clock after acquiring the row lock, not before waiting for another request.
		const now = new Date();
		if (!battle || battle.status !== "ACTIVE" || battle.battleEngineVersion !== ARENA_ENGINE_VERSION) fail("Arena battle is not active");
		if (battle.challengerId !== input.userId && battle.opponentId !== input.userId) fail("Battle is private", 403);
		if (battle.currentTurn !== input.turn) fail("Turn is out of sequence");
		const player = battle.players.find((entry) => entry.userId === input.userId);
		if (!player) fail("Battle participant missing", 403);
		const briefingPreplay = battle.currentTurn === 1 && battle.turns.length === 0 && !battle.turnDeadline;
		if (briefingPreplay) {
			if (!player.arenaReadyAt) fail("Finish the rules briefing before choosing your first card");
		} else if (!battle.turnDeadline || now >= battle.turnDeadline) {
			fail("The turn timer has expired");
		}
		const existing = await tx.battleArenaAction.findUnique({ where: { battleId_turn_userId: { battleId: input.battleId, turn: input.turn, userId: input.userId } } });
		if (existing) {
			if (existing.cardInstanceId === input.cardInstanceId && existing.zone === input.zone && existing.focusType === (input.focus?.type ?? null) && existing.moveCardInstanceId === (input.focus?.type === "MOVE" ? input.focus.cardId : null) && existing.moveTo === (input.focus?.type === "MOVE" ? input.focus.to : null)) return { outcome: null, battle, replay: true };
			fail("Action already locked for this turn");
		}
		const deck = deckSnapshot(player.arenaDeck);
		const card = deck.find((entry) => entry.id === input.cardInstanceId);
		if (!card) fail("Card is not in your battle deck", 403);
		const scout = await tx.battleArenaScout.findUnique({ where: { battleId_turn_userId: { battleId: input.battleId, turn: input.turn, userId: input.userId } } });
		if (scout && input.focus) fail("Only one Focus action is allowed per turn");
		const action: ArenaAction = { playerId: input.userId, card, zone: input.zone, ...(input.focus ? { focus: input.focus } : {}) };
		const error = validateArenaAction({ turn: input.turn, action, board: priorBoard(battle.turns), availableCards: deck, focus: player.focus });
		if (error) fail(error);
		await tx.battleArenaAction.create({ data: {
			battleId: input.battleId, turn: input.turn, userId: input.userId, cardInstanceId: input.cardInstanceId, zone: input.zone,
			focusType: input.focus?.type ?? null, moveCardInstanceId: input.focus?.type === "MOVE" ? input.focus.cardId : null,
			moveTo: input.focus?.type === "MOVE" ? input.focus.to : null,
		} });
		await tx.battlePlayer.update({ where: { id: player.id }, data: { afkStreak: 0, ...(input.focus ? { focus: { decrement: 1 } } : {}) } });
		const count = await tx.battleArenaAction.count({ where: { battleId: input.battleId, turn: input.turn } });
		return { outcome: count === 2 && Boolean(battle.turnDeadline) ? await resolveTurn(tx, battle, now) : null, battle, replay: false };
	});
	await finishAfterCommit(input.battleId, result.outcome, result.battle.challengerId, result.battle.opponentId);
	if (!result.outcome && !result.replay) emitToBattle(input.battleId, "battle:update", { turn: input.turn, status: "PLAYER_READY" });
	return { status: result.outcome?.completed ? "COMPLETED" : result.outcome ? "RESOLVED" : "LOCKED", turn: input.turn };
}

export async function scoutArena(input: { battleId: string; userId: string; turn: number }) {
	const zone = await prisma.$transaction(async (tx) => {
		const battle = await lockedBattle(tx, input.battleId);
		if (!battle || battle.status !== "ACTIVE" || battle.battleEngineVersion !== ARENA_ENGINE_VERSION) fail("Arena battle is not active");
		if (battle.challengerId !== input.userId && battle.opponentId !== input.userId) fail("Battle is private", 403);
		if (battle.currentTurn !== input.turn || !battle.turnDeadline || new Date() >= battle.turnDeadline) fail("The turn timer has expired");
		const own = await tx.battleArenaAction.findUnique({ where: { battleId_turn_userId: { battleId: input.battleId, turn: input.turn, userId: input.userId } } });
		if (own) fail("Scout must be used before locking your card");
		const player = battle.players.find((entry) => entry.userId === input.userId)!;
		const used = await tx.battleArenaScout.findUnique({ where: { battleId_turn_userId: { battleId: input.battleId, turn: input.turn, userId: input.userId } } });
		if (!used) {
			if (player.focus < 1) fail("Insufficient Focus");
			await tx.battleArenaScout.create({ data: { battleId: input.battleId, turn: input.turn, userId: input.userId } });
			await tx.battlePlayer.update({ where: { id: player.id }, data: { focus: { decrement: 1 } } });
		}
		const opponentId = input.userId === battle.challengerId ? battle.opponentId : battle.challengerId;
		const opponentAction = await tx.battleArenaAction.findUnique({ where: { battleId_turn_userId: { battleId: input.battleId, turn: input.turn, userId: opponentId } } });
		return opponentAction?.zone ?? null;
	});
	return { scoutZone: zone };
}

export async function settleOverdueArena(battleId: string) {
	let progressed = false;
	for (let attempt = 0; attempt < ARENA_TURNS; attempt++) {
		const now = new Date();
		const result = await prisma.$transaction(async (tx) => {
			const battle = await lockedBattle(tx, battleId);
			if (!battle || battle.status !== "ACTIVE" || battle.battleEngineVersion !== ARENA_ENGINE_VERSION || !battle.turnDeadline || battle.turnDeadline > now) return null;
			return { outcome: await resolveTurn(tx, battle, now), battle };
		});
		if (!result) break;
		progressed = true;
		await finishAfterCommit(battleId, result.outcome, result.battle.challengerId, result.battle.opponentId);
	}
	return progressed;
}

export async function getArenaSnapshot(battleId: string, userId: string) {
	const battle = await prisma.battle.findUniqueOrThrow({ where: { id: battleId }, include: {
		players: true, turns: { orderBy: { turn: "asc" } },
		arenaActions: { where: { turn: { in: [1, 2, 3, 4, 5] } } },
		arenaScouts: true,
	} });
	if (battle.challengerId !== userId && battle.opponentId !== userId) fail("Battle is private", 403);
	const opponentId = userId === battle.challengerId ? battle.opponentId : battle.challengerId;
	const player = battle.players.find((entry) => entry.userId === userId);
	const opponentPlayer = battle.players.find((entry) => entry.userId === opponentId);
	const actions = battle.arenaActions.filter((action) => action.turn === battle.currentTurn);
	const publicTurns = battle.status === "COMPLETED" ? ARENA_TURNS : battle.currentTurn - 1;
	const opponentFocus = ARENA_START_FOCUS
		- battle.arenaActions.filter((action) => action.userId === opponentId && action.turn <= publicTurns && action.focusType).length
		- battle.arenaScouts.filter((scout) => scout.userId === opponentId && scout.turn <= publicTurns).length;
	const board = priorBoard(battle.turns);
	const currentRules = arenaRulesForTurn(battle.currentTurn);
	const nextRules = battle.currentTurn < ARENA_TURNS ? arenaRulesForTurn(battle.currentTurn + 1) : null;
	const zoneValues = Object.fromEntries(ARENA_ZONES.map((zone) => [zone, {
		[battle.challengerId]: board.filter((placement) => placement.zone === zone && placement.playerId === battle.challengerId).reduce((sum, placement) => sum + placement.card[currentRules[zone]], 0),
		[battle.opponentId]: board.filter((placement) => placement.zone === zone && placement.playerId === battle.opponentId).reduce((sum, placement) => sum + placement.card[currentRules[zone]], 0),
	}]));
	const briefingActive = battle.status === "ACTIVE" && battle.currentTurn === 1 && battle.turns.length === 0 && !battle.turnDeadline;
	return { serverNow: new Date().toISOString(), ...buildArenaSnapshot({
		viewerId: userId, opponentId, turn: battle.currentTurn, deadline: battle.turnDeadline, actions,
		scoutUsed: battle.arenaScouts.some((scout) => scout.turn === battle.currentTurn && scout.userId === userId),
		board, scores: { [battle.challengerId]: battle.challengerScore, [battle.opponentId]: battle.opponentScore },
		focus: player?.focus ?? ARENA_START_FOCUS,
	}), currentRules, nextRules, zoneValues, opponentFocus,
		briefing: { active: briefingActive, ownReady: Boolean(player?.arenaReadyAt), opponentReady: Boolean(opponentPlayer?.arenaReadyAt) },
		phase: battle.status === "COMPLETED" || battle.status === "FORFEITED" ? "COMPLETED" : briefingActive ? "BRIEFING" : actions.some((action) => action.userId === userId) ? "LOCKED" : "CHOOSING" };
}
