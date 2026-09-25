import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { jsonSafe } from "../lib/json.js";
import { requireUser } from "../services/auth.service.js";
import { getRuntimeGameConfig } from "../services/config.service.js";

const deckCardDefinitionSelect = {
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

const detailedCards = {
	orderBy: { slot: "asc" as const },
	include: { cardInstance: { include: { definition: { select: deckCardDefinitionSelect } } } },
};

function validateCardIds(cardInstanceIds: string[], expected: number) {
	if (cardInstanceIds.length !== expected) {
		throw Object.assign(new Error(`Deck must contain ${expected} cards`), { statusCode: 409 });
	}
	if (new Set(cardInstanceIds).size !== cardInstanceIds.length) {
		throw Object.assign(new Error("Cards must be unique"), { statusCode: 409 });
	}
}

async function assertEditableDeck(tx: Prisma.TransactionClient, deckId: string, userId: string) {
	const deck = await tx.deck.findUniqueOrThrow({ where: { id: deckId }, include: { cards: true } });
	if (deck.userId !== userId) throw Object.assign(new Error("Deck does not belong to you"), { statusCode: 403 });
	const liveBattle = await tx.battlePlayer.findFirst({
		where: { deckId, battle: { status: { in: ["PENDING", "ACTIVE"] } } },
		select: { id: true },
	});
	if (liveBattle) {
		throw Object.assign(new Error("Ce deck est engagé dans un combat en cours et ne peut pas être modifié"), { statusCode: 409 });
	}
	return deck;
}

async function validateOwnedCards(
	tx: Prisma.TransactionClient,
	userId: string,
	cardInstanceIds: string[],
	currentDeckId?: string,
	currentCardIds: Set<string> = new Set(),
) {
	const cards = await tx.cardInstance.findMany({
		where: { id: { in: cardInstanceIds } },
		include: { deckCard: { select: { deckId: true } } },
	});
	if (cards.length !== cardInstanceIds.length) {
		throw Object.assign(new Error("One or more cards are unavailable"), { statusCode: 409 });
	}
	for (const card of cards) {
		const belongsToCurrentDeck = Boolean(currentDeckId && card.deckCard?.deckId === currentDeckId && currentCardIds.has(card.id));
		const statusAllowed = card.status === "AVAILABLE" || (belongsToCurrentDeck && card.status === "IN_DECK");
		if (card.ownerId !== userId || !statusAllowed || (card.deckCard && card.deckCard.deckId !== currentDeckId)) {
			throw Object.assign(new Error("One or more cards are unavailable"), { statusCode: 409 });
		}
	}
}

async function replaceDeckCards(
	tx: Prisma.TransactionClient,
	deckId: string,
	userId: string,
	cardInstanceIds: string[],
	currentCardIds: string[],
) {
	const current = new Set(currentCardIds);
	await validateOwnedCards(tx, userId, cardInstanceIds, deckId, current);
	await tx.deckCard.deleteMany({ where: { deckId } });
	if (currentCardIds.length) {
		await tx.cardInstance.updateMany({
			where: { id: { in: currentCardIds }, ownerId: userId, status: "IN_DECK" },
			data: { status: "AVAILABLE" },
		});
	}
	const claimed = await tx.cardInstance.updateMany({
		where: { id: { in: cardInstanceIds }, ownerId: userId, status: "AVAILABLE" },
		data: { status: "IN_DECK" },
	});
	if (claimed.count !== cardInstanceIds.length) {
		throw Object.assign(new Error("One or more cards became unavailable"), { statusCode: 409 });
	}
	await tx.deckCard.createMany({ data: cardInstanceIds.map((cardInstanceId, slot) => ({ deckId, cardInstanceId, slot })) });
}

export async function deckRoutes(app: FastifyInstance) {
	app.get("/decks", async (request) => {
		const user = await requireUser(request);
		const decks = await prisma.deck.findMany({
			where: { userId: user.id },
			orderBy: { updatedAt: "desc" },
			select: {
				id: true,
				name: true,
				active: true,
				updatedAt: true,
				_count: { select: { cards: true } },
			},
		});
		return jsonSafe(
			decks.map(({ _count, ...deck }) => ({
				...deck,
				cardCount: _count.cards,
			})),
		);
	});

	app.get("/decks/:id", async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const deck = await prisma.deck.findUniqueOrThrow({
			where: { id },
			include: { cards: detailedCards },
		});
		if (deck.userId !== user.id) throw Object.assign(new Error("Deck does not belong to you"), { statusCode: 403 });
		return jsonSafe(deck);
	});

	app.post("/decks", async (request, reply) => {
		const user = await requireUser(request);
		const config = await getRuntimeGameConfig();
		const input = z
			.object({
				name: z.string().trim().min(1).max(40),
				cardInstanceIds: z.array(z.string().uuid()).max(20).optional(),
				active: z.boolean().optional().default(false),
			})
			.parse(request.body);

		if (input.cardInstanceIds) validateCardIds(input.cardInstanceIds, config.battleDeckSize);
		if (input.active && !input.cardInstanceIds?.length) {
			throw Object.assign(new Error("An active deck must contain cards"), { statusCode: 409 });
		}

		const created = await prisma.$transaction(
			async (tx) => {
				if (input.cardInstanceIds) await validateOwnedCards(tx, user.id, input.cardInstanceIds);
				const deck = await tx.deck.create({ data: { userId: user.id, name: input.name } });
				if (input.cardInstanceIds) {
					const claimed = await tx.cardInstance.updateMany({
						where: { id: { in: input.cardInstanceIds }, ownerId: user.id, status: "AVAILABLE" },
						data: { status: "IN_DECK" },
					});
					if (claimed.count !== input.cardInstanceIds.length) {
						throw Object.assign(new Error("One or more cards became unavailable"), { statusCode: 409 });
					}
					await tx.deckCard.createMany({
						data: input.cardInstanceIds.map((cardInstanceId, slot) => ({ deckId: deck.id, cardInstanceId, slot })),
					});
				}
				if (input.active) {
					await tx.deck.updateMany({ where: { userId: user.id, active: true }, data: { active: false } });
					await tx.deck.update({ where: { id: deck.id }, data: { active: true } });
				}
				return tx.deck.findUniqueOrThrow({ where: { id: deck.id }, include: { cards: detailedCards } });
			},
			{ isolationLevel: "Serializable" },
		);
		reply.code(201).send(jsonSafe(created));
	});

	app.put("/decks/:id", async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const config = await getRuntimeGameConfig();
		const input = z
			.object({
				name: z.string().trim().min(1).max(40),
				cardInstanceIds: z.array(z.string().uuid()).max(20),
				active: z.boolean().optional(),
			})
			.parse(request.body);
		validateCardIds(input.cardInstanceIds, config.battleDeckSize);

		return prisma
			.$transaction(
				async (tx) => {
					await tx.$queryRaw`SELECT id FROM "Deck" WHERE id = ${id}::uuid FOR UPDATE`;
					const deck = await assertEditableDeck(tx, id, user.id);
					await replaceDeckCards(tx, id, user.id, input.cardInstanceIds, deck.cards.map((card) => card.cardInstanceId));
					await tx.deck.update({ where: { id }, data: { name: input.name } });
					if (input.active === true) {
						await tx.deck.updateMany({ where: { userId: user.id, active: true, id: { not: id } }, data: { active: false } });
						await tx.deck.update({ where: { id }, data: { active: true } });
					}
					return tx.deck.findUniqueOrThrow({ where: { id }, include: { cards: detailedCards } });
				},
				{ isolationLevel: "Serializable" },
			)
			.then(jsonSafe);
	});

	app.put("/decks/:id/cards", async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const config = await getRuntimeGameConfig();
		const { cardInstanceIds } = z.object({ cardInstanceIds: z.array(z.string().uuid()).max(20) }).parse(request.body);
		validateCardIds(cardInstanceIds, config.battleDeckSize);
		return prisma
			.$transaction(
				async (tx) => {
					await tx.$queryRaw`SELECT id FROM "Deck" WHERE id = ${id}::uuid FOR UPDATE`;
					const deck = await assertEditableDeck(tx, id, user.id);
					await replaceDeckCards(tx, id, user.id, cardInstanceIds, deck.cards.map((card) => card.cardInstanceId));
					return tx.deck.findUniqueOrThrow({ where: { id }, include: { cards: detailedCards } });
				},
				{ isolationLevel: "Serializable" },
			)
			.then(jsonSafe);
	});

	app.patch("/decks/:id/active", async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const config = await getRuntimeGameConfig();
		const deck = await prisma.deck.findUniqueOrThrow({ where: { id }, include: { cards: true } });
		if (deck.userId !== user.id) throw Object.assign(new Error("Deck does not belong to you"), { statusCode: 403 });
		if (deck.cards.length !== config.battleDeckSize) {
			throw Object.assign(new Error(`Deck must contain ${config.battleDeckSize} cards`), { statusCode: 409 });
		}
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
