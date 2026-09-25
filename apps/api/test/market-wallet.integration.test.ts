import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { prisma } from "../src/lib/prisma.js";
import { bullConnection, redis } from "../src/lib/redis.js";
import { placeBid, settleAuction } from "../src/services/market.service.js";

test.after(async () => {
	await Promise.allSettled([redis.quit(), bullConnection.quit(), prisma.$disconnect()]);
});

test("settlement credits a seller whose wallet is missing", async () => {
	const sellerId = randomUUID();
	const bidderId = randomUUID();
	const suffix = randomUUID().slice(0, 8);
	await prisma.user.createMany({ data: [
		{ id: sellerId, email: `seller-${suffix}@example.com`, username: `seller_${suffix}`, passwordHash: "unused" },
		{ id: bidderId, email: `bidder-${suffix}@example.com`, username: `bidder_${suffix}`, passwordHash: "unused" },
	] });
	const article = await prisma.wikipediaArticle.create({ data: {
		pageId: BigInt(Date.now()) * 100_000n + BigInt(Math.floor(Math.random() * 99_999)),
		title: `Wallet settlement ${suffix}`,
		normalizedTitle: `wallet settlement ${suffix}`,
		url: `https://fr.wikipedia.org/wiki/Wallet_settlement_${suffix}`,
		extract: "Article de test avec suffisamment de contenu pour vérifier le versement d'une vente au vendeur.",
		articleLength: 2_000,
	} });
	const definition = await prisma.cardDefinition.create({ data: {
		wikipediaArticleId: article.id, rarity: "BASIC", rarityScore: 0.1, rarityVersion: "test", rarityFactors: {},
		attack: 100, defense: 100, power: 100, statsVersion: "test", baseValue: 1n, marketValue: 1n,
	} });
	const card = await prisma.cardInstance.create({ data: { cardDefinitionId: definition.id, ownerId: sellerId, status: "IN_AUCTION" } });
	const auction = await prisma.auction.create({ data: {
		sellerId, cardInstanceId: card.id, startingPrice: 25n, currentPrice: 25n, minimumIncrement: 1n,
		endsAt: new Date(Date.now() + 60_000),
	} });
	try {
		await assert.rejects(
			placeBid({ auctionId: auction.id, bidderId, amount: 25n, idempotencyKey: randomUUID(), antiSnipeWindowSeconds: 0, antiSnipeExtensionSeconds: 0 }),
			(error: any) => error.statusCode === 409,
		);
		await prisma.wallet.create({ data: { userId: bidderId, balance: 50n } });
		await placeBid({ auctionId: auction.id, bidderId, amount: 25n, idempotencyKey: randomUUID(), antiSnipeWindowSeconds: 0, antiSnipeExtensionSeconds: 0 });
		await prisma.auction.update({ where: { id: auction.id }, data: { endsAt: new Date(Date.now() - 1000) } });
		await settleAuction(auction.id);
		assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId: sellerId } })).balance, 25n);
		assert.equal((await prisma.cardInstance.findUniqueOrThrow({ where: { id: card.id } })).ownerId, bidderId);
	} finally {
		await prisma.walletTransaction.deleteMany({ where: { wallet: { userId: { in: [sellerId, bidderId] } } } });
		await prisma.auctionBid.deleteMany({ where: { auctionId: auction.id } });
		await prisma.auction.delete({ where: { id: auction.id } });
		await prisma.cardInstance.delete({ where: { id: card.id } });
		await prisma.cardDefinition.delete({ where: { id: definition.id } });
		await prisma.wikipediaArticle.delete({ where: { id: article.id } });
		await prisma.user.deleteMany({ where: { id: { in: [sellerId, bidderId] } } });
	}
});
