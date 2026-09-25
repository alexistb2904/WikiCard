import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { buildApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { purgeCardDefinitions } from "../src/services/admin-card.service.js";
import { captchaProof } from "./auth-test-helpers.js";

function cookieHeader(setCookie: string | string[] | undefined): string {
	const rows = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
	return rows
		.map((value) => value.split(";", 1)[0])
		.filter(Boolean)
		.join("; ");
}

async function register(app: Awaited<ReturnType<typeof buildApp>>, prefix: string, remoteAddress?: string) {
	const suffix = randomUUID().slice(0, 8);
	const email = `${prefix}-${suffix}@example.com`;
	const username = `${prefix}_${suffix}`;
	const proof = await captchaProof(app, "register");
	const response = await app.inject({
		method: "POST",
		url: "/auth/register",
		...(remoteAddress ? { remoteAddress } : {}),
		payload: { email, username, password: "correct-horse-battery-staple", ageConfirmed: true, ...proof },
	});
	assert.equal(response.statusCode, 201, response.body);
	const user = await prisma.user.findUniqueOrThrow({ where: { email } });
	return { user, email, username, cookie: cookieHeader(response.headers["set-cookie"]) };
}

async function cleanupUsers(ids: string[]) {
	await prisma.walletTransaction.deleteMany({ where: { wallet: { userId: { in: ids } } } });
	await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

const app = await buildApp();
test.after(async () => {
	await app.close();
});

test("quest administration endpoints are not registered", async () => {
	const admin = await register(app, "adminquests");
	await prisma.user.update({ where: { id: admin.user.id }, data: { role: "ADMIN" } });
	try {
		assert.equal((await app.inject({ method: "GET", url: "/admin/quests", headers: { cookie: admin.cookie } })).statusCode, 404);
		assert.equal((await app.inject({ method: "PATCH", url: `/admin/quests/${randomUUID()}`, headers: { cookie: admin.cookie } })).statusCode, 404);
	} finally {
		await cleanupUsers([admin.user.id]);
	}
});

test("admin can inspect and operate a player account", async () => {
	const admin = await register(app, "admin");
	const target = await register(app, "target");
	await prisma.user.update({ where: { id: admin.user.id }, data: { role: "ADMIN" } });

	try {
		const detail = await app.inject({ method: "GET", url: `/admin/users/${target.user.id}`, headers: { cookie: admin.cookie } });
		assert.equal(detail.statusCode, 200, detail.body);
		const body = detail.json();
		assert.equal(body.user.username, target.username);
		assert.equal(body.user.email, target.email);
		assert.ok(Array.isArray(body.walletTransactions));
		assert.ok(Array.isArray(body.sessions));
		assert.ok(Array.isArray(body.cards));
		assert.ok(Array.isArray(body.decks));
		assert.ok(Array.isArray(body.packOpenings));

		const progression = await app.inject({
			method: "PATCH",
			url: `/admin/users/${target.user.id}/progression`,
			headers: { cookie: admin.cookie },
			payload: { xp: 4321, level: 9, packCount: 17, pityCounter: 4, wins: 12, losses: 3, reason: "Correction support joueur" },
		});
		assert.equal(progression.statusCode, 200, progression.body);
		const changed = await prisma.user.findUniqueOrThrow({ where: { id: target.user.id } });
		assert.equal(changed.xp, 4321);
		assert.equal(changed.level, 9);
		assert.equal(changed.packCount, 17);
		assert.equal(changed.pityCounter, 4);

		const revoke = await app.inject({
			method: "POST",
			url: `/admin/users/${target.user.id}/sessions/revoke`,
			headers: { cookie: admin.cookie },
			payload: { reason: "Déconnexion de sécurité demandée" },
		});
		assert.equal(revoke.statusCode, 200, revoke.body);
		const me = await app.inject({ method: "GET", url: "/me", headers: { cookie: target.cookie } });
		assert.equal(me.statusCode, 401);
	} finally {
		await cleanupUsers([admin.user.id, target.user.id]);
	}
});

test("admin can add credits to an account without a wallet", async () => {
	const admin = await register(app, "cwguide", `203.0.113.${Math.max(1, parseInt(randomUUID().slice(0, 2), 16))}`);
	const target = await register(app, "cwplayer", `203.0.113.${Math.max(1, parseInt(randomUUID().slice(0, 2), 16))}`);
	await prisma.user.update({ where: { id: admin.user.id }, data: { role: "ADMIN" } });
	await prisma.walletTransaction.deleteMany({ where: { wallet: { userId: target.user.id } } });
	await prisma.wallet.delete({ where: { userId: target.user.id } });
	try {
		const response = await app.inject({
			method: "POST",
			url: `/admin/users/${target.user.id}/credits`,
			headers: { cookie: admin.cookie },
			payload: { amount: "75", reason: "Correction du solde du joueur", idempotencyKey: randomUUID() },
		});
		assert.equal(response.statusCode, 200, response.body);
		const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId: target.user.id } });
		assert.equal(wallet.balance, 75n);
		const entry = await prisma.walletTransaction.findFirstOrThrow({ where: { walletId: wallet.id, type: "ADMIN_GRANT" } });
		assert.equal(entry.balanceBefore, 0n);
		assert.equal(entry.balanceAfter, 75n);
		const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "CREDITS_ADD", targetId: target.user.id } });
		assert.equal(audit.reason, "Correction du solde du joueur");
	} finally {
		await cleanupUsers([admin.user.id, target.user.id]);
	}
});

test("admin can grant and remove a card instance from a player inventory", async () => {
	const admin = await register(app, "admincard");
	const target = await register(app, "collector");
	await prisma.user.update({ where: { id: admin.user.id }, data: { role: "ADMIN" } });
	const pageId = BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 999));
	const article = await prisma.wikipediaArticle.create({
		data: {
			pageId,
			title: `Admin card ${pageId}`,
			normalizedTitle: `admin card ${pageId}`,
			url: `https://fr.wikipedia.org/wiki/Admin_card_${pageId}`,
			imageUrl: "https://upload.wikimedia.org/admin-test.jpg",
			extract: "Article de test suffisamment long et illustré pour valider les opérations administrateur sur un inventaire de joueur WikiCard.",
			articleLength: 2_000,
		},
	});
	const definition = await prisma.cardDefinition.create({
		data: {
			wikipediaArticleId: article.id,
			rarity: "RARE",
			rarityScore: 0.5,
			rarityVersion: "test",
			rarityFactors: {},
			attack: 2200,
			defense: 2100,
			power: 2150,
			statsVersion: "test",
			baseValue: 500n,
			marketValue: 500n,
		},
	});

	try {
		const playerCatalogue = await app.inject({
			method: "GET",
			url: `/cards?q=${encodeURIComponent(article.title)}`,
			headers: { cookie: target.cookie },
		});
		assert.equal(playerCatalogue.statusCode, 200, playerCatalogue.body);
		const playerCard = playerCatalogue.json().items.find((item: any) => item.id === definition.id);
		assert.ok(playerCard);
		assert.equal("rarityScore" in playerCard, false);
		assert.equal("rarityFactors" in playerCard, false);

		const adminCatalogue = await app.inject({
			method: "GET",
			url: `/cards?q=${encodeURIComponent(article.title)}`,
			headers: { cookie: admin.cookie },
		});
		assert.equal(adminCatalogue.statusCode, 200, adminCatalogue.body);
		const adminCard = adminCatalogue.json().items.find((item: any) => item.id === definition.id);
		assert.equal(adminCard.rarityScore, 0.5);
		assert.deepEqual(adminCard.rarityFactors, {});

		const grant = await app.inject({
			method: "POST",
			url: `/admin/cards/${definition.id}/grant`,
			headers: { cookie: admin.cookie },
			payload: { recipient: target.user.id, quantity: 2, reason: "Compensation support joueur" },
		});
		assert.equal(grant.statusCode, 200, grant.body);
		const instances = await prisma.cardInstance.findMany({ where: { ownerId: target.user.id, cardDefinitionId: definition.id } });
		assert.equal(instances.length, 2);

		const cardDetail = await app.inject({ method: "GET", url: `/admin/cards/${definition.id}`, headers: { cookie: admin.cookie } });
		assert.equal(cardDetail.statusCode, 200, cardDetail.body);
		assert.equal(cardDetail.json().definition.id, definition.id);
		assert.equal(cardDetail.json().instances.length, 2);

		const lock = await app.inject({
			method: "PATCH",
			url: `/admin/card-instances/${instances[1]!.id}`,
			headers: { cookie: admin.cookie },
			payload: { locked: true, reason: "Gel support temporaire de la carte" },
		});
		assert.equal(lock.statusCode, 200, lock.body);
		assert.equal((await prisma.cardInstance.findUniqueOrThrow({ where: { id: instances[1]!.id } })).status, "LOCKED");

		const unlock = await app.inject({
			method: "PATCH",
			url: `/admin/card-instances/${instances[1]!.id}`,
			headers: { cookie: admin.cookie },
			payload: { locked: false, reason: "Fin du gel support temporaire" },
		});
		assert.equal(unlock.statusCode, 200, unlock.body);
		assert.equal((await prisma.cardInstance.findUniqueOrThrow({ where: { id: instances[1]!.id } })).status, "AVAILABLE");

		const remove = await app.inject({
			method: "DELETE",
			url: `/admin/users/${target.user.id}/cards/${instances[0]!.id}`,
			headers: { cookie: admin.cookie },
			payload: { reason: "Retrait manuel après attribution erronée" },
		});
		assert.equal(remove.statusCode, 200, remove.body);
		assert.equal(await prisma.cardInstance.count({ where: { id: instances[0]!.id } }), 0);

		const deleteDefinition = await app.inject({
			method: "DELETE",
			url: `/admin/cards/${definition.id}`,
			headers: { cookie: admin.cookie },
			payload: { confirm: article.title, reason: "Suppression administrative de la définition de test" },
		});
		assert.equal(deleteDefinition.statusCode, 200, deleteDefinition.body);
		assert.equal(await prisma.cardDefinition.count({ where: { id: definition.id } }), 0);
		assert.equal(await prisma.cardInstance.count({ where: { cardDefinitionId: definition.id } }), 0);
		assert.equal(await prisma.wikipediaArticle.count({ where: { id: article.id } }), 1);
	} finally {
		await prisma.cardInstance.deleteMany({ where: { ownerId: target.user.id, cardDefinitionId: definition.id } });
		await prisma.cardDefinition.delete({ where: { id: definition.id } }).catch(() => undefined);
		await prisma.wikipediaArticle.delete({ where: { id: article.id } }).catch(() => undefined);
		await cleanupUsers([admin.user.id, target.user.id]);
	}
});

test("card purge service removes a selected definition and its dependent gameplay rows but keeps the Wikipedia article", async () => {
	const owner = await register(app, "purgeowner");
	const suffix = randomUUID().slice(0, 8);
	const article = await prisma.wikipediaArticle.create({
		data: {
			pageId: BigInt(Date.now()) * 10_000n + BigInt(Math.floor(Math.random() * 9999)),
			title: `Purge dependency ${suffix}`,
			normalizedTitle: `purge dependency ${suffix}`,
			url: `https://fr.wikipedia.org/wiki/Purge_${suffix}`,
			extract:
				"Article de test avec une description suffisamment longue pour vérifier la suppression administrative complète d'une définition de carte et de ses dépendances.",
			articleLength: 5_000,
		},
	});
	const definition = await prisma.cardDefinition.create({
		data: {
			wikipediaArticleId: article.id,
			rarity: "COMMON",
			rarityScore: 0.2,
			rarityVersion: "purge-test",
			rarityFactors: {},
			attack: 900,
			defense: 1100,
			power: 1000,
			statsVersion: "purge-test",
			baseValue: 100n,
			marketValue: 100n,
		},
	});
	const first = await prisma.cardInstance.create({ data: { cardDefinitionId: definition.id, ownerId: owner.user.id } });
	const second = await prisma.cardInstance.create({ data: { cardDefinitionId: definition.id, ownerId: owner.user.id } });
	const deck = await prisma.deck.create({ data: { userId: owner.user.id, name: `Purge ${suffix}` } });
	await prisma.deckCard.create({ data: { deckId: deck.id, cardInstanceId: first.id, slot: 0 } });
	await prisma.auction.create({
		data: {
			sellerId: owner.user.id,
			cardInstanceId: second.id,
			startingPrice: 100n,
			currentPrice: 100n,
			minimumIncrement: 10n,
			endsAt: new Date(Date.now() + 60_000),
		},
	});
	const opening = await prisma.packOpening.create({
		data: { userId: owner.user.id, idempotencyKey: randomUUID(), seed: 123, bestRarity: "COMMON" },
	});
	await prisma.packOpeningCard.create({
		data: { packOpeningId: opening.id, cardDefinitionId: definition.id, cardInstanceId: first.id, position: 0, rarity: "COMMON" },
	});

	try {
		const result = await purgeCardDefinitions([definition.id]);
		assert.equal(result.definitions, 1);
		assert.equal(await prisma.cardDefinition.count({ where: { id: definition.id } }), 0);
		assert.equal(await prisma.cardInstance.count({ where: { cardDefinitionId: definition.id } }), 0);
		assert.equal(await prisma.deckCard.count({ where: { deckId: deck.id } }), 0);
		assert.equal(await prisma.auction.count({ where: { cardInstanceId: second.id } }), 0);
		assert.equal(await prisma.packOpeningCard.count({ where: { packOpeningId: opening.id } }), 0);
		assert.equal(await prisma.wikipediaArticle.count({ where: { id: article.id } }), 1);
	} finally {
		await prisma.packOpening.deleteMany({ where: { id: opening.id } });
		await prisma.deck.deleteMany({ where: { id: deck.id } });
		await prisma.cardInstance.deleteMany({ where: { cardDefinitionId: definition.id } });
		await prisma.cardDefinition.deleteMany({ where: { id: definition.id } });
		await prisma.wikipediaArticle.deleteMany({ where: { id: article.id } });
		await cleanupUsers([owner.user.id]);
	}
});

test("dangerous card purge endpoint requires the exact confirmation phrase", async () => {
	const admin = await register(app, "adminpurge");
	await prisma.user.update({ where: { id: admin.user.id }, data: { role: "ADMIN" } });
	try {
		const response = await app.inject({
			method: "DELETE",
			url: "/admin/cards/purge",
			headers: { cookie: admin.cookie },
			payload: { confirm: "NON", reason: "Test de protection de la purge globale" },
		});
		assert.equal(response.statusCode, 400, response.body);
	} finally {
		await cleanupUsers([admin.user.id]);
	}
});

test("admin account deletion anonymizes the player and revokes access", async () => {
	const admin = await register(app, "admindelete");
	const target = await register(app, "delete");
	await prisma.user.update({ where: { id: admin.user.id }, data: { role: "ADMIN" } });

	try {
		const identityEdit = await app.inject({
			method: "PATCH",
			url: `/admin/users/${target.user.id}`,
			headers: { cookie: admin.cookie },
			payload: { avatarUrl: "https://example.com/avatar.png", reason: "Prépare le compte avant suppression RGPD" },
		});
		assert.equal(identityEdit.statusCode, 200, identityEdit.body);

		const response = await app.inject({
			method: "DELETE",
			url: `/admin/users/${target.user.id}`,
			headers: { cookie: admin.cookie },
			payload: { reason: "Demande de suppression traitée par le support" },
		});
		assert.equal(response.statusCode, 200, response.body);
		const deleted = await prisma.user.findUniqueOrThrow({ where: { id: target.user.id } });
		assert.equal(deleted.status, "DELETED");
		assert.equal(deleted.email, `deleted+${target.user.id}@invalid.wikicard`);
		assert.equal(deleted.avatarUrl, null);
		assert.notEqual(deleted.username, target.username);

		const me = await app.inject({ method: "GET", url: "/me", headers: { cookie: target.cookie } });
		assert.equal(me.statusCode, 401);
		const audit = await prisma.auditLog.findFirst({ where: { action: "USER_DELETE", targetId: target.user.id }, orderBy: { createdAt: "desc" } });
		assert.ok(audit);
		const identityAudit = await prisma.auditLog.findFirst({ where: { action: "USER_UPDATE", targetId: target.user.id }, orderBy: { createdAt: "desc" } });
		assert.deepEqual(identityAudit?.before, { redacted: true });
		assert.deepEqual(identityAudit?.after, { redacted: true });

		const progression = await app.inject({
			method: "PATCH",
			url: `/admin/users/${target.user.id}/progression`,
			headers: { cookie: admin.cookie },
			payload: { packCount: 5, reason: "Tentative de réactivation interdite" },
		});
		assert.equal(progression.statusCode, 409);

		const reactivationEdit = await app.inject({
			method: "PATCH",
			url: `/admin/users/${target.user.id}`,
			headers: { cookie: admin.cookie },
			payload: { status: "ACTIVE", reason: "Tentative de réactivation interdite" },
		});
		assert.equal(reactivationEdit.statusCode, 409);

		const credits = await app.inject({
			method: "POST",
			url: `/admin/users/${target.user.id}/credits`,
			headers: { cookie: admin.cookie },
			payload: { amount: "50", reason: "Tentative crédit compte supprimé", idempotencyKey: randomUUID() },
		});
		assert.equal(credits.statusCode, 409);
	} finally {
		await cleanupUsers([admin.user.id, target.user.id]);
	}
});
