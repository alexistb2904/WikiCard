import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { prisma } from "../src/lib/prisma.js";
import { getServerSalePreview, getServerSaleState, sellCardToServer, sellCardsToServerBulk } from "../src/services/card-server-sale.service.js";

test("server sale credits once and removes the sold instance", async (t) => {
	const saleState = await getServerSaleState();
	if (!saleState.enabled) {
		t.skip("server sale is disabled in this database");
		return;
	}
	const payout = BigInt(saleState.payoutPercent);
	const suffix = randomUUID().slice(0, 8);
	const user = await prisma.user.create({
		data: {
			email: `server-sale-${suffix}@example.com`,
			username: `sale_${suffix}`,
			passwordHash: "test",
			wallet: { create: { balance: 100n } },
		},
	});
	let articleId: string | null = null;
	let definitionId: string | null = null;
	try {
		const article = await prisma.wikipediaArticle.create({
			data: {
				pageId: BigInt(Date.now()) * 100_000n + BigInt(Math.floor(Math.random() * 99_999)),
				title: `Vente serveur ${suffix}`,
				normalizedTitle: `vente serveur ${suffix}`,
				url: `https://fr.wikipedia.org/wiki/Vente_serveur_${suffix}`,
			},
		});
		articleId = article.id;
		const definition = await prisma.cardDefinition.create({
			data: {
				wikipediaArticleId: article.id,
				rarity: "BASIC",
				rarityScore: 0.1,
				rarityVersion: "test",
				rarityFactors: {},
				attack: 100,
				defense: 100,
				power: 100,
				statsVersion: "test",
				baseValue: 100n,
				marketValue: 100n,
			},
		});
		definitionId = definition.id;
		const card = await prisma.cardInstance.create({ data: { ownerId: user.id, cardDefinitionId: definition.id } });

		const preview = await getServerSalePreview({ userId: user.id, cardDefinitionId: definition.id });
		assert.equal(preview.cardInstanceId, card.id);
		assert.equal(preview.marketValue, 100n);
		assert.equal(preview.payout, payout);

		await assert.rejects(
			() =>
				sellCardToServer({
					userId: user.id,
					cardInstanceId: card.id,
					expectedMarketValue: 99n,
					expectedPayout: payout,
					idempotencyKey: randomUUID(),
				}),
			/La cote a changé/
		);

		const idempotencyKey = randomUUID();
		const request = () =>
			sellCardToServer({
				userId: user.id,
				cardInstanceId: card.id,
				expectedMarketValue: 100n,
				expectedPayout: payout,
				idempotencyKey,
			});
		const [first, second] = await Promise.all([request(), request()]);
		assert.equal(first.payout, payout);
		assert.equal(second.payout, payout);
		assert.equal(Number(first.replayed) + Number(second.replayed), 1);
		assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } })).balance, 100n + payout);
		assert.equal(await prisma.walletTransaction.count({ where: { originType: "CardServerSale", originId: card.id } }), 1);
		const sold = await prisma.cardInstance.findUniqueOrThrow({ where: { id: card.id } });
		assert.equal(sold.status, "LOCKED");
		assert.ok(sold.recycledAt);
		await assert.rejects(
			() =>
				sellCardToServer({
					userId: user.id,
					cardInstanceId: card.id,
					expectedMarketValue: 100n,
					expectedPayout: payout,
					idempotencyKey: randomUUID(),
				}),
			/plus disponible/
		);
	} finally {
		await prisma.walletTransaction.deleteMany({ where: { wallet: { userId: user.id } } });
		await prisma.user.delete({ where: { id: user.id } });
		if (definitionId) await prisma.cardDefinition.delete({ where: { id: definitionId } });
		if (articleId) await prisma.wikipediaArticle.delete({ where: { id: articleId } });
	}
});


test("bulk server sale sells one free copy per definition in one idempotent wallet transaction", async (t) => {
	const saleState = await getServerSaleState();
	if (!saleState.enabled) {
		t.skip("server sale is disabled in this database");
		return;
	}
	const payout = BigInt(saleState.payoutPercent);
	const suffix = randomUUID().slice(0, 8);
	const user = await prisma.user.create({
		data: {
			email: `server-sale-bulk-${suffix}@example.com`,
			username: `salebulk_${suffix}`,
			passwordHash: "test",
			wallet: { create: { balance: 100n } },
		},
	});
	const articleIds: string[] = [];
	const definitionIds: string[] = [];
	try {
		for (const index of [1, 2]) {
			const article = await prisma.wikipediaArticle.create({
				data: {
					pageId: BigInt(Date.now()) * 100_000n + BigInt(index * 10_000 + Math.floor(Math.random() * 9_999)),
					title: `Vente serveur bulk ${suffix} ${index}`,
					normalizedTitle: `vente serveur bulk ${suffix} ${index}`,
					url: `https://fr.wikipedia.org/wiki/Vente_serveur_bulk_${suffix}_${index}`,
				},
			});
			articleIds.push(article.id);
			const definition = await prisma.cardDefinition.create({
				data: {
					wikipediaArticleId: article.id,
					rarity: "BASIC",
					rarityScore: 0.1,
					rarityVersion: "test",
					rarityFactors: {},
					attack: 100,
					defense: 100,
					power: 100,
					statsVersion: "test",
					baseValue: 100n,
					marketValue: 100n,
				},
			});
			definitionIds.push(definition.id);
		}

		await prisma.cardInstance.createMany({
			data: [
				{ ownerId: user.id, cardDefinitionId: definitionIds[0] },
				{ ownerId: user.id, cardDefinitionId: definitionIds[0] },
			],
		});

		const idempotencyKey = randomUUID();
		const request = () =>
			sellCardsToServerBulk({
				userId: user.id,
				cardDefinitionIds: [definitionIds[0], definitionIds[1], definitionIds[0]],
				idempotencyKey,
			});
		const [first, second] = await Promise.all([request(), request()]);

		assert.equal(first.soldCount, 1);
		assert.equal(second.soldCount, 1);
		assert.equal(first.payout, payout);
		assert.equal(second.payout, payout);
		assert.equal(Number(first.replayed) + Number(second.replayed), 1);
		assert.deepEqual(first.skippedDefinitionIds, [definitionIds[1]]);
		assert.deepEqual(second.skippedDefinitionIds, [definitionIds[1]]);
		assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } })).balance, 100n + payout);
		assert.equal(await prisma.walletTransaction.count({ where: { originType: "CardServerSaleBulk", originId: user.id } }), 1);
		assert.equal(await prisma.cardInstance.count({ where: { ownerId: user.id, cardDefinitionId: definitionIds[0], recycledAt: { not: null } } }), 1);
		assert.equal(await prisma.cardInstance.count({ where: { ownerId: user.id, cardDefinitionId: definitionIds[0], recycledAt: null } }), 1);
	} finally {
		await prisma.walletTransaction.deleteMany({ where: { wallet: { userId: user.id } } });
		await prisma.user.delete({ where: { id: user.id } });
		await prisma.cardDefinition.deleteMany({ where: { id: { in: definitionIds } } });
		await prisma.wikipediaArticle.deleteMany({ where: { id: { in: articleIds } } });
	}
});
