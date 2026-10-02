import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { authenticatedRateLimitKey, RATE_LIMITS } from "../lib/rate-limit.js";
import { redis } from "../lib/redis.js";
import { jsonSafe } from "../lib/json.js";
import { emitToBattle } from "../lib/realtime.js";
import { requireUser } from "../services/auth.service.js";
import { acceptBattle, createBattleChallenge, forfeitBattle, submitBattleAction } from "../services/battle.service.js";
import { createNotification } from "../services/notification.service.js";
import { ARENA_ENGINE_VERSION, ARENA_ZONES } from "@wikicard/shared";
import { getArenaSnapshot, readyArenaBattle, scoutArena, settleOverdueArena, submitArenaAction } from "../services/arena.service.js";
import { arenaPlayerView } from "../services/arena-state.js";

export async function battleRoutes(app: FastifyInstance) {
	app.get("/battles", async (request) => {
		const user = await requireUser(request);
		return jsonSafe(
			await prisma.battle.findMany({
				where: { OR: [{ challengerId: user.id }, { opponentId: user.id }] },
				orderBy: { createdAt: "desc" },
				take: 50,
				include: { challenger: { select: { username: true, avatarUrl: true } }, opponent: { select: { username: true, avatarUrl: true } } },
			})
		);
	});

	app.post("/battles", { config: { rateLimit: RATE_LIMITS.battleControl } }, async (request) => {
		const user = await requireUser(request);
		const input = z.object({ opponentUsername: z.string().min(3).max(24), deckId: z.string().uuid() }).parse(request.body);
		return createBattleChallenge({ challengerId: user.id, ...input });
	});

	app.post("/battles/:id/accept", { config: { rateLimit: RATE_LIMITS.battleControl } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const { deckId } = z.object({ deckId: z.string().uuid() }).parse(request.body);
		const accepted = await acceptBattle({ battleId: id, userId: user.id, deckId });
		emitToBattle(id, "battle:update", { status: "ACTIVE" });
		return accepted;
	});

	app.post("/battles/:id/ready", { config: { rateLimit: { max: 10, timeWindow: "1 minute", groupId: "battle-ready", keyGenerator: authenticatedRateLimitKey } } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		return readyArenaBattle({ battleId: id, userId: user.id });
	});

	app.post("/battles/:id/decline", { config: { rateLimit: RATE_LIMITS.battleControl } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const outcome = await prisma.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM "Battle" WHERE id = ${id}::uuid FOR UPDATE`;
			const battle = await tx.battle.findUniqueOrThrow({ where: { id } });
			if (battle.opponentId !== user.id) throw Object.assign(new Error("This challenge is not for you"), { statusCode: 403 });
			if (battle.status !== "PENDING") throw Object.assign(new Error("Challenge is no longer pending"), { statusCode: 409 });
			const updated = await tx.battle.update({ where: { id }, data: { status: "CANCELLED" } });
			return { updated, challengerId: battle.challengerId };
		});
		await createNotification({
			userId: outcome.challengerId,
			type: "BATTLE_DECLINED",
			title: "Défi refusé",
			body: "Votre adversaire a refusé le duel.",
			metadata: { battleId: id },
		});
		emitToBattle(id, "battle:update", { status: "CANCELLED" });
		return outcome.updated;
	});

	app.post("/battles/:id/cancel", { config: { rateLimit: RATE_LIMITS.battleControl } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const result = await prisma.battle.updateMany({ where: { id, challengerId: user.id, status: "PENDING" }, data: { status: "CANCELLED" } });
		if (!result.count) throw Object.assign(new Error("This pending challenge cannot be cancelled"), { statusCode: 409 });
		emitToBattle(id, "battle:update", { status: "CANCELLED" });
		return { ok: true };
	});

	app.post("/battles/:id/forfeit", { config: { rateLimit: { max: 4, timeWindow: "1 minute", groupId: "battle-forfeit", keyGenerator: authenticatedRateLimitKey } } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const result = await forfeitBattle({ battleId: id, userId: user.id });
		emitToBattle(id, "battle:update", { status: "FORFEITED", winnerId: result.winnerId });
		return jsonSafe(result);
	});

	app.post("/battles/:id/actions", { config: { rateLimit: { max: 20, timeWindow: "1 minute", groupId: "battle-http-action", keyGenerator: authenticatedRateLimitKey } } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const battle = await prisma.battle.findUnique({ where: { id }, select: { battleEngineVersion: true } });
		let result;
		if (battle?.battleEngineVersion === ARENA_ENGINE_VERSION) {
			const input = z.object({
				turn: z.number().int().min(1).max(5), cardInstanceId: z.string().uuid(), zone: z.enum(ARENA_ZONES),
				focus: z.discriminatedUnion("type", [
					z.object({ type: z.literal("BOOST") }),
					z.object({ type: z.literal("MOVE"), cardId: z.string().uuid(), to: z.enum(ARENA_ZONES) }),
				]).nullish(),
			}).parse(request.body);
			result = await submitArenaAction({ battleId: id, userId: user.id, turn: input.turn, cardInstanceId: input.cardInstanceId, zone: input.zone, focus: input.focus ?? null });
		} else {
			const { cardInstanceId } = z.object({ cardInstanceId: z.string().uuid() }).parse(request.body);
			result = await submitBattleAction({ battleId: id, userId: user.id, cardInstanceId });
		}
		emitToBattle(id, "battle:update", result);
		return jsonSafe(result);
	});

	app.post("/battles/:id/scout", { config: { rateLimit: { max: 8, timeWindow: "1 minute", groupId: "battle-scout", keyGenerator: authenticatedRateLimitKey } } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const { turn } = z.object({ turn: z.number().int().min(1).max(5) }).parse(request.body);
		return scoutArena({ battleId: id, userId: user.id, turn });
	});

	app.get("/battles/:id", async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		// Reading the current state also catches up a missed worker deadline.
		const access = await prisma.battle.findUnique({ where: { id }, select: { challengerId: true, opponentId: true, battleEngineVersion: true } });
		if (!access) throw Object.assign(new Error("Battle not found"), { statusCode: 404 });
		if (access.challengerId !== user.id && access.opponentId !== user.id) throw Object.assign(new Error("Battle is private"), { statusCode: 403 });
		if (access.battleEngineVersion === ARENA_ENGINE_VERSION) await settleOverdueArena(id);
		const battle = await prisma.battle.findUniqueOrThrow({
			where: { id },
			include: {
				challenger: {
					select: {
						username: true,
						avatarUrl: true,
						level: true,
						wins: true,
						showcaseSlots: {
							orderBy: { slot: "asc" },
							take: 5,
							select: {
								id: true,
								slot: true,
								cardInstance: {
									select: {
										id: true,
										serialNumber: true,
										definition: { include: { article: true } },
									},
								},
							},
						},
					},
				},
				opponent: {
					select: {
						username: true,
						avatarUrl: true,
						level: true,
						wins: true,
						showcaseSlots: {
							orderBy: { slot: "asc" },
							take: 5,
							select: {
								id: true,
								slot: true,
								cardInstance: {
									select: {
										id: true,
										serialNumber: true,
										definition: { include: { article: true } },
									},
								},
							},
						},
					},
				},
				players: { include: { deck: { select: { id: true, name: true } } } },
				turns: { orderBy: { turn: "asc" } },
			},
		});
		if (battle.challengerId !== user.id && battle.opponentId !== user.id) throw Object.assign(new Error("Battle is private"), { statusCode: 403 });
		const ownPlayer = battle.players.find((player) => player.userId === user.id);
		const ownDeck = ownPlayer?.deckId && battle.battleEngineVersion !== ARENA_ENGINE_VERSION
			? await prisma.deck.findUnique({
					where: { id: ownPlayer.deckId },
					include: { cards: { orderBy: { slot: "asc" }, include: { cardInstance: { include: { definition: { include: { article: true } } } } } } },
				})
			: null;
		// The Arena hand comes from the immutable challenge-time deck, even if a player later edits their collection.
		const snapshotIds = battle.battleEngineVersion === ARENA_ENGINE_VERSION && Array.isArray(ownPlayer?.arenaDeck)
			? ownPlayer.arenaDeck.flatMap((card) => typeof card === "object" && card !== null && !Array.isArray(card) && typeof card.id === "string" ? [card.id] : [])
			: [];
		const snapshotCards = snapshotIds.length ? await prisma.cardInstance.findMany({ where: { id: { in: snapshotIds } }, select: { id: true, definition: { include: { article: true } } } }) : [];
		const arenaOwnDeck = ownPlayer ? { id: ownPlayer.deckId, name: ownPlayer.deck?.name ?? "Deck Arena (supprimé)", cards: snapshotIds.flatMap((id) => {
			const cardInstance = snapshotCards.find((card) => card.id === id);
			return cardInstance ? [{ cardInstance }] : [];
		}) } : null;
		const nextTurn = battle.turns.length + 1;
		const pendingActionCardId =
			battle.status === "ACTIVE" ? await redis.hget(`battle:${battle.id}:turn:${nextTurn}:actions`, user.id).catch(() => null) : null;
		const arena = battle.battleEngineVersion === ARENA_ENGINE_VERSION ? await getArenaSnapshot(id, user.id) : null;
		const visibleCardIds = arena ? (arena.board as Array<{ card: { id: string } }>).map((entry) => entry.card.id) : [];
		const visibleCards = visibleCardIds.length ? await prisma.cardInstance.findMany({ where: { id: { in: visibleCardIds } }, select: { id: true, definition: { include: { article: true } } } }) : [];
		return jsonSafe({
			...battle,
			...(arena ? { arena: { ...arena, visibleCards } } : {}),
			pendingActionCardId,
			players: battle.players.map((player) => arena ? arenaPlayerView(player, user.id, arenaOwnDeck) : { ...player, deck: player.userId === user.id ? ownDeck : player.deck }),
		});
	});
}
