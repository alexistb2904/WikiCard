import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { jsonSafe } from "../lib/json.js";
import { requireUser } from "../services/auth.service.js";
import { getRuntimeGameConfig } from "../services/config.service.js";

export async function deckRoutes(app: FastifyInstance) {
  app.get("/decks", async (request) => {
    const user = await requireUser(request);
    return jsonSafe(await prisma.deck.findMany({ where: { userId: user.id }, orderBy: { updatedAt: "desc" }, include: { cards: { orderBy: { slot: "asc" }, include: { cardInstance: { include: { definition: { include: { article: true } } } } } } } }));
  });

  app.post("/decks", async (request, reply) => {
    const user = await requireUser(request);
    const { name } = z.object({ name: z.string().trim().min(1).max(40) }).parse(request.body);
    const deck = await prisma.deck.create({ data: { userId: user.id, name } });
    reply.code(201).send(deck);
  });

  app.put("/decks/:id/cards", async (request) => {
    const user = await requireUser(request);
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const config = await getRuntimeGameConfig();
    const { cardInstanceIds } = z.object({ cardInstanceIds: z.array(z.string().uuid()).length(config.battleDeckSize).refine((ids) => new Set(ids).size === ids.length, "Cards must be unique") }).parse(request.body);
    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Deck" WHERE id = ${id}::uuid FOR UPDATE`;
      const deck = await tx.deck.findUniqueOrThrow({ where: { id }, include: { cards: true } });
      if (deck.userId !== user.id) throw Object.assign(new Error("Deck does not belong to you"), { statusCode: 403 });
      const cards = await tx.cardInstance.findMany({ where: { id: { in: cardInstanceIds } } });
      if (cards.length !== cardInstanceIds.length || cards.some((card) => card.ownerId !== user.id || card.status === "IN_AUCTION" || card.status === "LOCKED")) {
        throw Object.assign(new Error("One or more cards are unavailable"), { statusCode: 409 });
      }
      const oldIds = deck.cards.map((entry) => entry.cardInstanceId);
      await tx.deckCard.deleteMany({ where: { deckId: id } });
      if (oldIds.length) await tx.cardInstance.updateMany({ where: { id: { in: oldIds }, status: "IN_DECK" }, data: { status: "AVAILABLE" } });
      await tx.deckCard.createMany({ data: cardInstanceIds.map((cardInstanceId, slot) => ({ deckId: id, cardInstanceId, slot })) });
      await tx.cardInstance.updateMany({ where: { id: { in: cardInstanceIds } }, data: { status: "IN_DECK" } });
      return tx.deck.findUniqueOrThrow({ where: { id }, include: { cards: { orderBy: { slot: "asc" }, include: { cardInstance: { include: { definition: { include: { article: true } } } } } } } });
    }).then(jsonSafe);
  });

  app.patch("/decks/:id/active", async (request) => {
    const user = await requireUser(request);
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const deck = await prisma.deck.findUniqueOrThrow({ where: { id }, include: { cards: true } });
    if (deck.userId !== user.id) throw Object.assign(new Error("Deck does not belong to you"), { statusCode: 403 });
    if (deck.cards.length === 0) throw Object.assign(new Error("Deck is empty"), { statusCode: 409 });
    await prisma.$transaction([
      prisma.deck.updateMany({ where: { userId: user.id, active: true }, data: { active: false } }),
      prisma.deck.update({ where: { id }, data: { active: true } }),
    ]);
    return { ok: true };
  });

  app.delete("/decks/:id", async (request) => {
    const user = await requireUser(request);
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Deck" WHERE id = ${id}::uuid FOR UPDATE`;
      const deck = await tx.deck.findUniqueOrThrow({ where: { id }, include: { cards: true, _count: { select: { battlePlayers: true } } } });
      if (deck.userId !== user.id) throw Object.assign(new Error("Deck does not belong to you"), { statusCode: 403 });
      if (deck._count.battlePlayers > 0) throw Object.assign(new Error("Ce deck est utilisé dans un combat et ne peut pas être supprimé"), { statusCode: 409 });
      await tx.deckCard.deleteMany({ where: { deckId: id } });
      await tx.cardInstance.updateMany({ where: { id: { in: deck.cards.map((card) => card.cardInstanceId) }, status: "IN_DECK" }, data: { status: "AVAILABLE" } });
      await tx.deck.delete({ where: { id } });
      return { ok: true };
    });
  });
}
