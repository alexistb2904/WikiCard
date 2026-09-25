import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { redis } from "../lib/redis.js";
import { jsonSafe } from "../lib/json.js";
import { emitToBattle } from "../lib/realtime.js";
import { requireUser } from "../services/auth.service.js";
import { acceptBattle, createBattleChallenge, submitBattleAction } from "../services/battle.service.js";
import { createNotification } from "../services/notification.service.js";

const battleCardDefinitionSelect = {
	id: true,
	rarity: true,
	attack: true,
	defense: true,
	power: true,
	baseValue: true,
	marketValue: true,
	imageOverrideUrl: true,
	article: {
		select: {
			id: true,
			title: true,
			description: true,
			imageUrl: true,
			url: true,
			tags: true,
			avgDailyViews90d: true,
			avgDailyViews365d: true,
		},
	},
} as const;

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

	app.post("/battles", async (request) => {
		const user = await requireUser(request);
		const input = z.object({ opponentUsername: z.string().min(3).max(24), deckId: z.string().uuid() }).parse(request.body);
		return createBattleChallenge({ challengerId: user.id, ...input });
	});

	app.post("/battles/:id/accept", async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const { deckId } = z.object({ deckId: z.string().uuid() }).parse(request.body);
		const accepted = await acceptBattle({ battleId: id, userId: user.id, deckId });
		emitToBattle(id, "battle:update", { status: "ACTIVE" });
		return accepted;
	});

	app.post("/battles/:id/decline", async (request) => {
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

	app.post("/battles/:id/cancel", async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const result = await prisma.battle.updateMany({ where: { id, challengerId: user.id, status: "PENDING" }, data: { status: "CANCELLED" } });
		if (!result.count) throw Object.assign(new Error("This pending challenge cannot be cancelled"), { statusCode: 409 });
		emitToBattle(id, "battle:update", { status: "CANCELLED" });
		return { ok: true };
	});

	app.post("/battles/:id/actions", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const { cardInstanceId } = z.object({ cardInstanceId: z.string().uuid() }).parse(request.body);
		const result = await submitBattleAction({ battleId: id, userId: user.id, cardInstanceId });
		emitToBattle(id, "battle:update", result);
		return jsonSafe(result);
	});

	app.get("/battles/:id", async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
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
										definition: { select: battleCardDefinitionSelect },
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
										definition: { select: battleCardDefinitionSelect },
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
		const ownDeck = ownPlayer
			? await prisma.deck.findUnique({
					where: { id: ownPlayer.deckId },
					include: { cards: { orderBy: { slot: "asc" }, include: { cardInstance: { include: { definition: { select: battleCardDefinitionSelect } } } } } },
				})
			: null;
		const nextTurn = battle.turns.length + 1;
		const pendingActionCardId =
			battle.status === "ACTIVE" ? await redis.hget(`battle:${battle.id}:turn:${nextTurn}:actions`, user.id).catch(() => null) : null;
		return jsonSafe({
			...battle,
			pendingActionCardId,
			players: battle.players.map((player) => ({ ...player, deck: player.userId === user.id ? ownDeck : player.deck })),
		});
	});
}
