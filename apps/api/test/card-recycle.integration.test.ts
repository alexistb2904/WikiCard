import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { buildApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { createAuction } from "../src/services/market.service.js";
import { calculateRecycleReward, recycleCard } from "../src/services/card-recycle.service.js";
import { captchaProof } from "./auth-test-helpers.js";

function cookieHeader(setCookie: string | string[] | undefined): string {
	const rows = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
	return rows.map((value) => value.split(";", 1)[0]).filter(Boolean).join("; ");
}

async function register(app: Awaited<ReturnType<typeof buildApp>>, prefix: string) {
	const suffix = randomUUID().slice(0, 8);
	const email = `${prefix}-${suffix}@example.com`;
	const proof = await captchaProof(app, "register");
	const response = await app.inject({
		method: "POST",
		url: "/auth/register",
		payload: { email, username: `${prefix}_${suffix}`, password: "correct-horse-battery-staple", ageConfirmed: true, ...proof },
	});
	assert.equal(response.statusCode, 201, response.body);
	const user = await prisma.user.findUniqueOrThrow({ where: { email } });
	return { user, cookie: cookieHeader(response.headers["set-cookie"]) };
}

async function createOwnedCard(ownerId: string, label: string) {
	const suffix = randomUUID().slice(0, 8);
	const article = await prisma.wikipediaArticle.create({
		data: {
			pageId: BigInt(Date.now()) * 100_000n + BigInt(Math.floor(Math.random() * 99_999)),
			title: `Recycle ${label} ${suffix}`,
			normalizedTitle: `recycle ${label} ${suffix}`,
			url: `https://fr.wikipedia.org/wiki/Recycle_${suffix}`,
			description: "Carte de test pour le recyclage.",
			extract: "Carte de test avec suffisamment de contenu pour valider le flux de recyclage atomique.",
			articleLength: 2_000,
		},
	});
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
			baseValue: 1n,
			marketValue: 1n,
		},
	});
	const instance = await prisma.cardInstance.create({ data: { cardDefinitionId: definition.id, ownerId } });
	return { article, definition, instance };
}

async function cleanupUser(userId: string) {
	await prisma.walletTransaction.deleteMany({ where: { wallet: { userId } } });
	await prisma.user.delete({ where: { id: userId } }).catch(() => undefined);
}

test("recycle rewards scale with stats while respecting the configured ceiling", () => {
	const config = { minCredits: 1, maxCredits: 10, statDivisor: 3000 };
	assert.equal(calculateRecycleReward({ attack: 100, defense: 100, power: 100 }, config), 1n);
	assert.equal(calculateRecycleReward({ attack: 4500, defense: 4500, power: 4500 }, config), 5n);
	assert.equal(calculateRecycleReward({ attack: 10_000, defense: 10_000, power: 10_000 }, config), 10n);
});

const app = await buildApp();
test.after(async () => {
	await app.close();
});

test("recycling a card is atomic and concurrent idempotent", async () => {
	const player = await register(app, "recycle");
	const owned = await createOwnedCard(player.user.id, "atomic");
	const key = randomUUID();

	try {
		const before = await prisma.wallet.findUniqueOrThrow({ where: { userId: player.user.id } });
		const preview = await app.inject({
			method: "GET",
			url: `/collection/recycle-preview/${owned.definition.id}`,
			headers: { cookie: player.cookie },
		});
		assert.equal(preview.statusCode, 200, preview.body);
		assert.equal(preview.json().cardInstanceId, owned.instance.id);
		assert.equal(preview.json().reward, "1");

		const request = () =>
			app.inject({
				method: "POST",
				url: `/collection/${owned.instance.id}/recycle`,
				headers: { cookie: player.cookie, "idempotency-key": key },
			});

		const [first, second] = await Promise.all([request(), request()]);
		assert.equal(first.statusCode, 200, first.body);
		assert.equal(second.statusCode, 200, second.body);

		const after = await prisma.wallet.findUniqueOrThrow({ where: { userId: player.user.id } });
		assert.equal(after.balance, before.balance + 1n);
		const recycled = await prisma.cardInstance.findUniqueOrThrow({ where: { id: owned.instance.id } });
		assert.equal(recycled.status, "LOCKED");
		assert.ok(recycled.recycledAt);
		const collection = await app.inject({ method: "GET", url: "/collection/instances", headers: { cookie: player.cookie } });
		assert.equal(collection.statusCode, 200, collection.body);
		assert.equal(collection.json().items.some((item: { id: string }) => item.id === owned.instance.id), false);
		assert.equal(
			await prisma.walletTransaction.count({ where: { originType: "CardRecycle", originId: owned.instance.id } }),
			1,
			"concurrent retries must create exactly one reward transaction",
		);

		const replay = await request();
		assert.equal(replay.statusCode, 200, replay.body);
		assert.equal(replay.json().replayed, true);
		assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId: player.user.id } })).balance, before.balance + 1n);

		const differentKey = await app.inject({
			method: "POST",
			url: `/collection/${owned.instance.id}/recycle`,
			headers: { cookie: player.cookie, "idempotency-key": randomUUID() },
		});
		assert.equal(differentKey.statusCode, 409, differentKey.body);
		assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId: player.user.id } })).balance, before.balance + 1n);
	} finally {
		await cleanupUser(player.user.id);
		await prisma.cardDefinition.delete({ where: { id: owned.definition.id } }).catch(() => undefined);
		await prisma.wikipediaArticle.delete({ where: { id: owned.article.id } }).catch(() => undefined);
	}
});

test("bulk recycling uses one idempotent wallet transaction for several selected cards", async () => {
	const player = await register(app, "recyclebulk");
	const first = await createOwnedCard(player.user.id, "bulk-a");
	const second = await createOwnedCard(player.user.id, "bulk-b");
	const key = randomUUID();

	try {
		const before = await prisma.wallet.findUniqueOrThrow({ where: { userId: player.user.id } });
		const request = () =>
			app.inject({
				method: "POST",
				url: "/collection/recycle/bulk",
				headers: { cookie: player.cookie, "idempotency-key": key },
				payload: { definitionIds: [first.definition.id, second.definition.id, first.definition.id] },
			});

		const [left, right] = await Promise.all([request(), request()]);
		assert.equal(left.statusCode, 200, left.body);
		assert.equal(right.statusCode, 200, right.body);
		assert.equal(left.json().recycledCount, 2);
		assert.equal(right.json().recycledCount, 2);

		const reward = BigInt(left.json().reward);
		const after = await prisma.wallet.findUniqueOrThrow({ where: { userId: player.user.id } });
		assert.equal(after.balance, before.balance + reward);
		assert.equal(
			await prisma.walletTransaction.count({ where: { wallet: { userId: player.user.id }, originType: "CardRecycleBulk", idempotencyKey: key } }),
			1,
		);
		for (const instanceId of [first.instance.id, second.instance.id]) {
			const instance = await prisma.cardInstance.findUniqueOrThrow({ where: { id: instanceId } });
			assert.equal(instance.status, "LOCKED");
			assert.ok(instance.recycledAt);
		}

		const replay = await request();
		assert.equal(replay.statusCode, 200, replay.body);
		assert.equal(replay.json().replayed, true);
		assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId: player.user.id } })).balance, before.balance + reward);
	} finally {
		await cleanupUser(player.user.id);
		for (const owned of [first, second]) {
			await prisma.cardDefinition.delete({ where: { id: owned.definition.id } }).catch(() => undefined);
			await prisma.wikipediaArticle.delete({ where: { id: owned.article.id } }).catch(() => undefined);
		}
	}
});

test("recycling credits an existing player whose wallet is missing", async () => {
	const userId = randomUUID();
	await prisma.user.create({ data: { id: userId, email: `recycle-${userId}@example.com`, username: `recycle_${userId.slice(0, 8)}`, passwordHash: "unused" } });
	const owned = await createOwnedCard(userId, "wallet");
	try {
		const result = await recycleCard({ userId, cardInstanceId: owned.instance.id, idempotencyKey: randomUUID() });
		assert.equal(result.balance, 1n);
		assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId } })).balance, 1n);
		const recycled = await prisma.cardInstance.findUniqueOrThrow({ where: { id: owned.instance.id } });
		assert.equal(recycled.status, "LOCKED");
		assert.ok(recycled.recycledAt);
	} finally {
		await prisma.cardInstance.deleteMany({ where: { id: owned.instance.id } });
		await cleanupUser(userId);
		await prisma.cardDefinition.delete({ where: { id: owned.definition.id } }).catch(() => undefined);
		await prisma.wikipediaArticle.delete({ where: { id: owned.article.id } }).catch(() => undefined);
	}
});

test("showcase and historical auction links do not block recycling", async () => {
	const player = await register(app, "recyclehistory");
	const owned = await createOwnedCard(player.user.id, "history");
	const auction = await prisma.auction.create({
		data: {
			sellerId: player.user.id,
			cardInstanceId: owned.instance.id,
			startingPrice: 10n,
			currentPrice: 10n,
			minimumIncrement: 1n,
			status: "SETTLED",
			endsAt: new Date(Date.now() - 60_000),
			settledAt: new Date(),
		},
	});
	await prisma.profileShowcaseSlot.create({ data: { userId: player.user.id, cardInstanceId: owned.instance.id, slot: 0 } });

	try {
		const preview = await app.inject({
			method: "GET",
			url: `/collection/recycle-preview/${owned.definition.id}`,
			headers: { cookie: player.cookie },
		});
		assert.equal(preview.statusCode, 200, preview.body);
		assert.equal(preview.json().cardInstanceId, owned.instance.id);

		const response = await app.inject({
			method: "POST",
			url: `/collection/${owned.instance.id}/recycle`,
			headers: { cookie: player.cookie, "idempotency-key": randomUUID() },
		});
		assert.equal(response.statusCode, 200, response.body);
		assert.equal(await prisma.profileShowcaseSlot.count({ where: { cardInstanceId: owned.instance.id } }), 0);
		assert.equal(await prisma.auction.count({ where: { id: auction.id } }), 1, "historical auction must be preserved");
		const recycled = await prisma.cardInstance.findUniqueOrThrow({ where: { id: owned.instance.id } });
		assert.ok(recycled.recycledAt);
	} finally {
		await prisma.auctionBid.deleteMany({ where: { auctionId: auction.id } });
		await prisma.auction.deleteMany({ where: { id: auction.id } });
		await cleanupUser(player.user.id);
		await prisma.cardDefinition.delete({ where: { id: owned.definition.id } }).catch(() => undefined);
		await prisma.wikipediaArticle.delete({ where: { id: owned.article.id } }).catch(() => undefined);
	}
});

test("completed trade history does not block recycling", async () => {
	const player = await register(app, "recycletrade");
	const other = await register(app, "recycletradeother");
	const owned = await createOwnedCard(player.user.id, "trade-history");
	const trade = await prisma.trade.create({
		data: {
			initiatorId: player.user.id,
			recipientId: other.user.id,
			status: "COMPLETED",
			completedAt: new Date(),
			items: {
				create: {
					offeredById: player.user.id,
					cardInstanceId: owned.instance.id,
					side: "INITIATOR",
					snapshot: { title: owned.article.title, serialNumber: owned.instance.serialNumber.toString() },
				},
			},
		},
	});

	try {
		const preview = await app.inject({
			method: "GET",
			url: `/collection/recycle-preview/${owned.definition.id}`,
			headers: { cookie: player.cookie },
		});
		assert.equal(preview.statusCode, 200, preview.body);

		const response = await app.inject({
			method: "POST",
			url: `/collection/${owned.instance.id}/recycle`,
			headers: { cookie: player.cookie, "idempotency-key": randomUUID() },
		});
		assert.equal(response.statusCode, 200, response.body);
		assert.equal(await prisma.tradeItem.count({ where: { tradeId: trade.id, cardInstanceId: owned.instance.id } }), 1);
		assert.ok((await prisma.cardInstance.findUniqueOrThrow({ where: { id: owned.instance.id } })).recycledAt);
	} finally {
		await prisma.trade.deleteMany({ where: { id: trade.id } });
		await Promise.all([cleanupUser(player.user.id), cleanupUser(other.user.id)]);
		await prisma.cardDefinition.delete({ where: { id: owned.definition.id } }).catch(() => undefined);
		await prisma.wikipediaArticle.delete({ where: { id: owned.article.id } }).catch(() => undefined);
	}
});

test("recycle errors explain deck, auction and pending trade blockers", async () => {
	const owner = await register(app, "recycleblocked");
	const recipient = await register(app, "recycleblockedother");
	const deckCard = await createOwnedCard(owner.user.id, "deck-block");
	const auctionCard = await createOwnedCard(owner.user.id, "auction-block");
	const tradeCard = await createOwnedCard(owner.user.id, "trade-block");
	const deck = await prisma.deck.create({ data: { userId: owner.user.id, name: "Deck principal" } });
	await prisma.deckCard.create({ data: { deckId: deck.id, cardInstanceId: deckCard.instance.id, slot: 0 } });
	await prisma.cardInstance.update({ where: { id: deckCard.instance.id }, data: { status: "IN_DECK" } });
	const auction = await createAuction({ sellerId: owner.user.id, cardInstanceId: auctionCard.instance.id, startingPrice: 10n, durationMinutes: 60 });
	const trade = await prisma.trade.create({
		data: {
			initiatorId: owner.user.id,
			recipientId: recipient.user.id,
			status: "PENDING_RECIPIENT",
			items: {
				create: {
					offeredById: owner.user.id,
					cardInstanceId: tradeCard.instance.id,
					side: "INITIATOR",
					snapshot: { title: tradeCard.article.title, serialNumber: tradeCard.instance.serialNumber.toString() },
				},
			},
		},
	});
	await prisma.cardInstance.update({ where: { id: tradeCard.instance.id }, data: { status: "LOCKED" } });

	try {
		const deckPreview = await app.inject({
			method: "GET",
			url: `/collection/recycle-preview/${deckCard.definition.id}`,
			headers: { cookie: owner.cookie },
		});
		assert.equal(deckPreview.statusCode, 409, deckPreview.body);
		assert.match(deckPreview.json().message, /deck « Deck principal »/);

		const auctionPreview = await app.inject({
			method: "GET",
			url: `/collection/recycle-preview/${auctionCard.definition.id}`,
			headers: { cookie: owner.cookie },
		});
		assert.equal(auctionPreview.statusCode, 409, auctionPreview.body);
		assert.match(auctionPreview.json().message, /enchère active/);

		const tradePreview = await app.inject({
			method: "GET",
			url: `/collection/recycle-preview/${tradeCard.definition.id}`,
			headers: { cookie: owner.cookie },
		});
		assert.equal(tradePreview.statusCode, 409, tradePreview.body);
		assert.match(tradePreview.json().message, /échange en attente de réponse/);

		const directDeckRecycle = await app.inject({
			method: "POST",
			url: `/collection/${deckCard.instance.id}/recycle`,
			headers: { cookie: owner.cookie, "idempotency-key": randomUUID() },
		});
		assert.equal(directDeckRecycle.statusCode, 409, directDeckRecycle.body);
		assert.match(directDeckRecycle.json().message, /deck « Deck principal »/);
	} finally {
		await prisma.trade.deleteMany({ where: { id: trade.id } });
		await prisma.auction.deleteMany({ where: { id: auction.id } });
		await prisma.deck.deleteMany({ where: { id: deck.id } });
		await Promise.all([cleanupUser(owner.user.id), cleanupUser(recipient.user.id)]);
		for (const owned of [deckCard, auctionCard, tradeCard]) {
			await prisma.cardDefinition.delete({ where: { id: owned.definition.id } }).catch(() => undefined);
			await prisma.wikipediaArticle.delete({ where: { id: owned.article.id } }).catch(() => undefined);
		}
	}
});

test("recycling rejects foreign and unavailable cards without paying", async () => {
	const owner = await register(app, "recycleowner");
	const other = await register(app, "recycleother");
	const owned = await createOwnedCard(owner.user.id, "guard");

	try {
		const ownerBefore = (await prisma.wallet.findUniqueOrThrow({ where: { userId: owner.user.id } })).balance;
		const otherBefore = (await prisma.wallet.findUniqueOrThrow({ where: { userId: other.user.id } })).balance;

		const foreign = await app.inject({
			method: "POST",
			url: `/collection/${owned.instance.id}/recycle`,
			headers: { cookie: other.cookie, "idempotency-key": randomUUID() },
		});
		assert.equal(foreign.statusCode, 403, foreign.body);

		await prisma.cardInstance.update({ where: { id: owned.instance.id }, data: { status: "IN_DECK" } });
		const unavailable = await app.inject({
			method: "POST",
			url: `/collection/${owned.instance.id}/recycle`,
			headers: { cookie: owner.cookie, "idempotency-key": randomUUID() },
		});
		assert.equal(unavailable.statusCode, 409, unavailable.body);

		assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId: owner.user.id } })).balance, ownerBefore);
		assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId: other.user.id } })).balance, otherBefore);
		assert.equal(await prisma.cardInstance.count({ where: { id: owned.instance.id } }), 1);
	} finally {
		await prisma.cardInstance.deleteMany({ where: { id: owned.instance.id } });
		await Promise.all([cleanupUser(owner.user.id), cleanupUser(other.user.id)]);
		await prisma.cardDefinition.delete({ where: { id: owned.definition.id } }).catch(() => undefined);
		await prisma.wikipediaArticle.delete({ where: { id: owned.article.id } }).catch(() => undefined);
	}
});


test("concurrent auction creation cannot duplicate the same card", async () => {
	const player = await register(app, "auctionguard");
	const owned = await createOwnedCard(player.user.id, "auction");

	try {
		const attempts = await Promise.allSettled([
			createAuction({ sellerId: player.user.id, cardInstanceId: owned.instance.id, startingPrice: 10n, durationMinutes: 60 }),
			createAuction({ sellerId: player.user.id, cardInstanceId: owned.instance.id, startingPrice: 10n, durationMinutes: 60 }),
		]);
		assert.equal(attempts.filter((result) => result.status === "fulfilled").length, 1);
		assert.equal(attempts.filter((result) => result.status === "rejected").length, 1);
		assert.equal(await prisma.auction.count({ where: { cardInstanceId: owned.instance.id } }), 1);
		assert.equal((await prisma.cardInstance.findUniqueOrThrow({ where: { id: owned.instance.id } })).status, "IN_AUCTION");
	} finally {
		await prisma.auction.deleteMany({ where: { cardInstanceId: owned.instance.id } });
		await prisma.cardInstance.deleteMany({ where: { id: owned.instance.id } });
		await cleanupUser(player.user.id);
		await prisma.cardDefinition.delete({ where: { id: owned.definition.id } }).catch(() => undefined);
		await prisma.wikipediaArticle.delete({ where: { id: owned.article.id } }).catch(() => undefined);
	}
});
