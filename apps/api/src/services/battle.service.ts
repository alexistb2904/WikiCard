import { randomBytes } from "node:crypto";
import type { Prisma } from "../../generated/prisma/client.js";
import { BATTLE_ENGINE_VERSION, DEFAULT_GAME_CONFIG, LEGACY_BATTLE_ENGINE_VERSION, levelFromXp, resolveBattleRound, resolveLegacyBattleRound } from "@wikicard/shared";
import { prisma } from "../lib/prisma.js";
import { redis } from "../lib/redis.js";
import { recordGameEvent } from "./quest.service.js";
import { recordGuildBattleWin } from "./guild-competition.service.js";
import { createNotification } from "./notification.service.js";
import { ARENA_ENGINE_VERSION } from "@wikicard/shared";
import { snapshotArenaDeck } from "./arena.service.js";

async function validateDeck(userId: string, deckId: string, db: Pick<Prisma.TransactionClient, "deck"> = prisma) {
	const deck = await db.deck.findUnique({ where: { id: deckId }, include: { cards: { include: { cardInstance: true } } } });
	if (!deck || deck.userId !== userId) throw Object.assign(new Error("Deck not found"), { statusCode: 404 });
	if (deck.cards.length !== DEFAULT_GAME_CONFIG.battleDeckSize)
		throw Object.assign(new Error(`Deck must contain ${DEFAULT_GAME_CONFIG.battleDeckSize} cards`), { statusCode: 409 });
	if (deck.cards.some((entry) => entry.cardInstance.ownerId !== userId || entry.cardInstance.status === "IN_AUCTION" || entry.cardInstance.status === "LOCKED")) {
		throw Object.assign(new Error("Deck contains an unavailable card"), { statusCode: 409 });
	}
	return deck;
}

export async function createBattleChallenge(input: { challengerId: string; opponentUsername: string; deckId: string }) {
	const opponent = await prisma.user.findFirst({
		where: { username: { equals: input.opponentUsername, mode: "insensitive" }, status: "ACTIVE" },
		select: { id: true },
	});
	if (!opponent) throw Object.assign(new Error("Opponent not found"), { statusCode: 404 });
	if (opponent.id === input.challengerId) throw Object.assign(new Error("You cannot challenge yourself"), { statusCode: 400 });
	const seed = randomBytes(4).readUInt32BE(0) & 0x7fffffff;
	const battle = await prisma.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT id FROM "Deck" WHERE id = ${input.deckId}::uuid FOR UPDATE`;
		await validateDeck(input.challengerId, input.deckId, tx);
		return tx.battle.create({
		data: {
			challengerId: input.challengerId,
			opponentId: opponent.id,
			seed,
			battleEngineVersion: ARENA_ENGINE_VERSION,
			players: { create: { userId: input.challengerId, deckId: input.deckId, arenaDeck: await snapshotArenaDeck(tx, input.deckId) as unknown as Prisma.InputJsonValue } },
		},
		});
	});
	await createNotification({
		userId: opponent.id,
		type: "BATTLE_CHALLENGE",
		title: "Nouveau défi",
		body: "Un joueur vous défie en duel WikiCard.",
		metadata: { battleId: battle.id },
	});
	return battle;
}

export async function acceptBattle(input: { battleId: string; userId: string; deckId: string }) {
	const battle = await prisma.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT id FROM "Deck" WHERE id = ${input.deckId}::uuid FOR UPDATE`;
		await validateDeck(input.userId, input.deckId, tx);
		await tx.$queryRaw`SELECT id FROM "Battle" WHERE id = ${input.battleId}::uuid FOR UPDATE`;
		const current = await tx.battle.findUniqueOrThrow({ where: { id: input.battleId } });
		if (current.opponentId !== input.userId) throw Object.assign(new Error("This challenge is not for you"), { statusCode: 403 });
		if (current.status !== "PENDING") throw Object.assign(new Error("Challenge is no longer pending"), { statusCode: 409 });
		await tx.battlePlayer.create({ data: { battleId: current.id, userId: input.userId, deckId: input.deckId, arenaDeck: await snapshotArenaDeck(tx, input.deckId) as unknown as Prisma.InputJsonValue } });
		const acceptedAt = new Date();
		// Arena starts in a briefing phase. The authoritative 60 s clock only starts
		// after both players explicitly confirm that they have read the rules.
		await tx.battle.update({ where: { id: current.id }, data: { status: "ACTIVE", acceptedAt, turnDeadline: null } });
		return tx.battle.findUniqueOrThrow({ where: { id: current.id }, include: { players: true } });
	});
	await createNotification({
		userId: battle.challengerId,
		type: "BATTLE_ACCEPTED",
		title: "Défi accepté",
		body: "Votre duel peut commencer.",
		metadata: { battleId: battle.id },
	});
	return { id: battle.id, status: battle.status, acceptedAt: battle.acceptedAt, turnDeadline: battle.turnDeadline };
}

export async function forfeitBattle(input: { battleId: string; userId: string }) {
	const outcome = await prisma.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT id FROM "Battle" WHERE id = ${input.battleId}::uuid FOR UPDATE`;
		const battle = await tx.battle.findUniqueOrThrow({ where: { id: input.battleId } });
		if (battle.challengerId !== input.userId && battle.opponentId !== input.userId) {
			throw Object.assign(new Error("Battle is private"), { statusCode: 403 });
		}
		if (battle.status === "FORFEITED") {
			return { processed: false, battle, winnerId: battle.winnerId, loserId: input.userId };
		}
		if (battle.status !== "ACTIVE") {
			throw Object.assign(new Error("Only an active battle can be forfeited"), { statusCode: 409 });
		}
		const winnerId = input.userId === battle.challengerId ? battle.opponentId : battle.challengerId;
		const loserId = input.userId;
		const completedAt = new Date();
		const [winner, loser] = await Promise.all([
			tx.user.findUniqueOrThrow({ where: { id: winnerId }, select: { xp: true } }),
			tx.user.findUniqueOrThrow({ where: { id: loserId }, select: { xp: true } }),
		]);
		const winnerXp = winner.xp + 50;
		const loserXp = loser.xp + 15;
		await tx.user.update({ where: { id: winnerId }, data: { wins: { increment: 1 }, xp: winnerXp, level: levelFromXp(winnerXp) } });
		await tx.user.update({ where: { id: loserId }, data: { losses: { increment: 1 }, xp: loserXp, level: levelFromXp(loserXp) } });
		const updated = await tx.battle.update({
			where: { id: battle.id },
			data: { status: "FORFEITED", winnerId, completedAt, turnDeadline: null },
		});
		return { processed: true, battle: updated, winnerId, loserId };
	});
	if (outcome.processed && outcome.winnerId) {
		await Promise.allSettled([
			recordGameEvent({ userId: outcome.winnerId, eventType: "BATTLE_WIN", idempotencyKey: `battle-win:${input.battleId}` }),
			recordGuildBattleWin({ winnerUserId: outcome.winnerId, loserUserId: outcome.loserId, battleId: input.battleId }),
			createNotification({
				userId: outcome.winnerId,
				type: "BATTLE_RESULT",
				title: "Victoire par forfait",
				body: "Votre adversaire a quitté le duel. La victoire vous est attribuée.",
				metadata: { battleId: input.battleId, reason: "forfeit" },
			}),
			createNotification({
				userId: outcome.loserId,
				type: "BATTLE_RESULT",
				title: "Défaite par forfait",
				body: "Vous avez quitté le duel en cours.",
				metadata: { battleId: input.battleId, reason: "forfeit" },
			}),
		]);
		await redis.del(`battle:${input.battleId}:turn:${outcome.battle.currentTurn}:actions`).catch(() => undefined);
	}
	return { id: outcome.battle.id, status: outcome.battle.status, winnerId: outcome.winnerId, completedAt: outcome.battle.completedAt };
}

export async function submitBattleAction(input: { battleId: string; userId: string; cardInstanceId: string }) {
	const battle = await prisma.battle.findUnique({ where: { id: input.battleId }, include: { players: true, turns: { orderBy: { turn: "asc" } } } });
	if (!battle || battle.status !== "ACTIVE") throw Object.assign(new Error("Battle is not active"), { statusCode: 409 });
	if (battle.battleEngineVersion === ARENA_ENGINE_VERSION) throw Object.assign(new Error("Use the Arena action with turn and zone"), { statusCode: 409 });
	const player = battle.players.find((entry) => entry.userId === input.userId);
	if (!player) throw Object.assign(new Error("You are not part of this battle"), { statusCode: 403 });
	const deckCard = await prisma.deckCard.findUnique({ where: { cardInstanceId: input.cardInstanceId }, include: { cardInstance: true } });
	if (!deckCard || deckCard.deckId !== player.deckId || deckCard.cardInstance.ownerId !== input.userId)
		throw Object.assign(new Error("Card is not in your battle deck"), { statusCode: 403 });
	const used = new Set<string>();
	for (const turn of battle.turns) {
		const actions = turn.actions as Record<string, string>;
		for (const value of Object.values(actions)) used.add(value);
	}
	if (used.has(input.cardInstanceId)) throw Object.assign(new Error("This card has already been played"), { statusCode: 409 });

	const turnNumber = battle.turns.length + 1;
	const key = `battle:${battle.id}:turn:${turnNumber}:actions`;
	const inserted = await redis.hsetnx(key, input.userId, input.cardInstanceId);
	await redis.expire(key, 600);
	if (!inserted) {
		const existing = await redis.hget(key, input.userId);
		if (existing !== input.cardInstanceId) throw Object.assign(new Error("Action already locked for this turn"), { statusCode: 409 });
	}
	const actions = await redis.hgetall(key);
	if (inserted && Object.keys(actions).length === 1) {
		const otherUserId = input.userId === battle.challengerId ? battle.opponentId : battle.challengerId;
		await createNotification({
			userId: otherUserId,
			type: "BATTLE_MOVE",
			title: "Votre adversaire a joué",
			body: `Manche ${turnNumber} : sa carte est verrouillée. À vous de jouer.`,
			metadata: { battleId: battle.id, turn: turnNumber },
		}).catch(() => undefined);
	}
	if (Object.keys(actions).length < 2) return { status: "WAITING" as const, turn: turnNumber };
	return resolvePendingTurn(battle.id, turnNumber, key);
}

async function resolvePendingTurn(battleId: string, turnNumber: number, redisKey: string) {
	const lockKey = `${redisKey}:lock`;
	const lock = await redis.set(lockKey, "1", "EX", 8, "NX");
	if (!lock) return { status: "RESOLVING" as const, turn: turnNumber };
	try {
		const actions = await redis.hgetall(redisKey);
		if (Object.keys(actions).length < 2) return { status: "WAITING" as const, turn: turnNumber };
		const outcome = await prisma.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM "Battle" WHERE id = ${battleId}::uuid FOR UPDATE`;
			const battle = await tx.battle.findUniqueOrThrow({ where: { id: battleId }, include: { players: true, turns: { orderBy: { turn: "asc" } } } });
			const existingTurn = battle.turns.find((turn) => turn.turn === turnNumber);
			if (existingTurn) return { battle, turn: existingTurn, completed: battle.status === "COMPLETED", winnerId: battle.winnerId };
			if (battle.status !== "ACTIVE") throw Object.assign(new Error("Battle is no longer active"), { statusCode: 409 });
			if (battle.turns.length + 1 !== turnNumber) throw Object.assign(new Error("Turn is out of sequence"), { statusCode: 409 });

			const firstId = battle.challengerId;
			const secondId = battle.opponentId;
			const firstCardId = actions[firstId];
			const secondCardId = actions[secondId];
			if (!firstCardId || !secondCardId) throw new Error("Both player actions are required");
			const [firstCard, secondCard] = await Promise.all([
				tx.cardInstance.findUniqueOrThrow({ where: { id: firstCardId }, include: { definition: true, deckCard: true } }),
				tx.cardInstance.findUniqueOrThrow({ where: { id: secondCardId }, include: { definition: true, deckCard: true } }),
			]);
			const firstPlayer = battle.players.find((p) => p.userId === firstId);
			const secondPlayer = battle.players.find((p) => p.userId === secondId);
			if (!firstPlayer || !secondPlayer || firstCard.deckCard?.deckId !== firstPlayer.deckId || secondCard.deckCard?.deckId !== secondPlayer.deckId) {
				throw Object.assign(new Error("Invalid battle card ownership"), { statusCode: 409 });
			}
			const resolver = battle.battleEngineVersion === LEGACY_BATTLE_ENGINE_VERSION ? resolveLegacyBattleRound : resolveBattleRound;
			const result = resolver(
				turnNumber,
				{ playerId: firstId, card: { id: firstCard.id, attack: firstCard.definition.attack, defense: firstCard.definition.defense, power: firstCard.definition.power } },
				{
					playerId: secondId,
					card: { id: secondCard.id, attack: secondCard.definition.attack, defense: secondCard.definition.defense, power: secondCard.definition.power },
				},
				battle.seed
			);
			let challengerScore = battle.challengerScore + (result.winnerId === firstId ? 1 : 0);
			let opponentScore = battle.opponentScore + (result.winnerId === secondId ? 1 : 0);
			let completed = challengerScore >= 3 || opponentScore >= 3 || turnNumber >= 5;
			let winnerId: string | null = challengerScore > opponentScore ? firstId : opponentScore > challengerScore ? secondId : null;
			if (completed && !winnerId) {
				const cumulative = [...battle.turns.map((turn) => turn.result as any), result];
				const firstTotal = cumulative.reduce((sum, item) => sum + Number(item.firstScore ?? 0), 0);
				const secondTotal = cumulative.reduce((sum, item) => sum + Number(item.secondScore ?? 0), 0);
				winnerId = firstTotal === secondTotal ? null : firstTotal > secondTotal ? firstId : secondId;
			}
			const turn = await tx.battleTurn.create({
				data: { battleId, turn: turnNumber, actions: { [firstId]: firstCardId, [secondId]: secondCardId }, result: result as unknown as Prisma.InputJsonValue },
			});
			await tx.battle.update({
				where: { id: battleId },
				data: {
					challengerScore,
					opponentScore,
					...(completed ? { status: "COMPLETED", completedAt: new Date(), winnerId } : {}),
				},
			});
			if (completed && winnerId) {
				const loserId = winnerId === firstId ? secondId : firstId;
				const [winner, loser] = await Promise.all([
					tx.user.findUniqueOrThrow({ where: { id: winnerId }, select: { xp: true } }),
					tx.user.findUniqueOrThrow({ where: { id: loserId }, select: { xp: true } }),
				]);
				const winnerXp = winner.xp + 50;
				const loserXp = loser.xp + 15;
				await tx.user.update({ where: { id: winnerId }, data: { wins: { increment: 1 }, xp: winnerXp, level: levelFromXp(winnerXp) } });
				await tx.user.update({ where: { id: loserId }, data: { losses: { increment: 1 }, xp: loserXp, level: levelFromXp(loserXp) } });
			}
			return { battle: { ...battle, challengerScore, opponentScore }, turn, completed, winnerId };
		});
		if (outcome.completed && outcome.winnerId) {
			const loserId = outcome.winnerId === outcome.battle.challengerId ? outcome.battle.opponentId : outcome.battle.challengerId;
			await Promise.all([
				recordGameEvent({ userId: outcome.winnerId, eventType: "BATTLE_WIN", idempotencyKey: `battle-win:${battleId}` }),
				recordGuildBattleWin({ winnerUserId: outcome.winnerId, loserUserId: loserId, battleId }),
				createNotification({
					userId: outcome.winnerId,
					type: "BATTLE_RESULT",
					title: "Victoire",
					body: "Vous remportez le duel WikiCard.",
					metadata: { battleId },
				}),
				createNotification({
					userId: loserId,
					type: "BATTLE_RESULT",
					title: "Défaite",
					body: "Le duel est terminé. Revanche ?",
					metadata: { battleId },
				}),
			]);
		}
		await redis.del(redisKey);
		return { status: outcome.completed ? ("COMPLETED" as const) : ("RESOLVED" as const), turn: turnNumber, result: outcome.turn.result, winnerId: outcome.winnerId };
	} finally {
		await redis.del(lockKey);
	}
}
