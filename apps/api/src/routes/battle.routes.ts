import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { jsonSafe } from "../lib/json.js";
import { requireUser } from "../services/auth.service.js";
import { acceptBattle, createBattleChallenge, submitBattleAction } from "../services/battle.service.js";

export async function battleRoutes(app: FastifyInstance) {
  app.get("/battles", async (request) => {
    const user = await requireUser(request);
    return jsonSafe(await prisma.battle.findMany({
      where: { OR: [{ challengerId: user.id }, { opponentId: user.id }] },
      orderBy: { createdAt: "desc" }, take: 50,
      include: { challenger: { select: { username: true, avatarUrl: true } }, opponent: { select: { username: true, avatarUrl: true } } },
    }));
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
    return acceptBattle({ battleId: id, userId: user.id, deckId });
  });

  app.post("/battles/:id/actions", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request) => {
    const user = await requireUser(request);
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const { cardInstanceId } = z.object({ cardInstanceId: z.string().uuid() }).parse(request.body);
    return jsonSafe(await submitBattleAction({ battleId: id, userId: user.id, cardInstanceId }));
  });

  app.get("/battles/:id", async (request) => {
    const user = await requireUser(request);
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const battle = await prisma.battle.findUniqueOrThrow({
      where: { id },
      include: {
        challenger: { select: { username: true } },
        opponent: { select: { username: true } },
        players: { include: { deck: { select: { id: true, name: true } } } },
        turns: { orderBy: { turn: "asc" } },
      },
    });
    if (battle.challengerId !== user.id && battle.opponentId !== user.id) throw Object.assign(new Error("Battle is private"), { statusCode: 403 });
    const ownPlayer = battle.players.find((player) => player.userId === user.id);
    const ownDeck = ownPlayer
      ? await prisma.deck.findUnique({
          where: { id: ownPlayer.deckId },
          include: { cards: { orderBy: { slot: "asc" }, include: { cardInstance: { include: { definition: { include: { article: true } } } } } } },
        })
      : null;
    return jsonSafe({
      ...battle,
      players: battle.players.map((player) => ({ ...player, deck: player.userId === user.id ? ownDeck : player.deck })),
    });
  });
}
