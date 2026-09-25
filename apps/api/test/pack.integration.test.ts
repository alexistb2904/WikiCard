import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { buildApp } from "../src/app.js";
import { captchaProof } from "./auth-test-helpers.js";
import { prisma } from "../src/lib/prisma.js";
import * as packService from "../src/services/pack.service.js";

function cookieHeader(setCookie: string | string[] | undefined): string {
	const rows = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
	return rows
		.map((value) => value.split(";", 1)[0])
		.filter(Boolean)
		.join("; ");
}

test("register -> wallet -> open pack is idempotent", async () => {
	const suffix = randomUUID().slice(0, 8);
	const pageId = BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 999));
	const article = await prisma.wikipediaArticle.create({
		data: {
			pageId,
			title: `Carte test ${suffix}`,
			normalizedTitle: `carte test ${suffix}`,
			url: `https://fr.wikipedia.org/wiki/Test_${suffix}`,
			imageUrl: `https://upload.wikimedia.org/test-${suffix}.jpg`,
			description: "Article de test illustré avec suffisamment de contenu.",
			extract: "Article de test illustré avec suffisamment de contenu pour représenter une carte jouable dans le catalogue WikiCard.",
			articleLength: 2_000,
			hydratedAt: new Date(),
			statsUpdatedAt: new Date(),
		},
	});
	const definition = await prisma.cardDefinition.create({
		data: {
			wikipediaArticleId: article.id,
			rarity: "BASIC",
			rarityScore: 0.1,
			rarityVersion: "test",
			rarityFactors: {},
			attack: 1200,
			defense: 1300,
			power: 1250,
			statsVersion: "test",
			baseValue: 100n,
			marketValue: 100n,
		},
	});
	const extras = await Promise.all(
		Array.from({ length: 4 }, async (_, index) => {
			const extra = await prisma.wikipediaArticle.create({
				data: {
					pageId: pageId + BigInt(index + 1),
					title: `Carte test ${suffix} ${index + 1}`,
					normalizedTitle: `carte test ${suffix} ${index + 1}`,
					url: `https://fr.wikipedia.org/wiki/Test_${suffix}_${index + 1}`,
					imageUrl: `https://upload.wikimedia.org/test-${suffix}-${index + 1}.jpg`,
					description: "Article de test illustré avec suffisamment de contenu.",
					extract: "Article de test illustré avec suffisamment de contenu pour représenter une carte jouable dans le catalogue WikiCard.",
					articleLength: 2_000,
					hydratedAt: new Date(),
					statsUpdatedAt: new Date(),
				},
			});
			const card = await prisma.cardDefinition.create({
				data: {
					wikipediaArticleId: extra.id,
					rarity: "BASIC",
					rarityScore: 0.1,
					rarityVersion: "test",
					rarityFactors: {},
					attack: 1200,
					defense: 1300,
					power: 1250,
					statsVersion: "test",
					baseValue: 100n,
					marketValue: 100n,
				},
			});
			return { extra, card };
		})
	);

	const app = await buildApp();
	try {
		const proof = await captchaProof(app, "register");
		const register = await app.inject({
			method: "POST",
			url: "/auth/register",
			payload: { email: `player-${suffix}@example.com`, username: `player_${suffix}`, password: "correct-horse-battery-staple", ageConfirmed: true, ...proof },
		});
		assert.equal(register.statusCode, 201, register.body);
		const cookie = cookieHeader(register.headers["set-cookie"]);
		assert.ok(cookie.includes("wikicard_session="));

		const me = await app.inject({ method: "GET", url: "/me", headers: { cookie } });
		assert.equal(me.statusCode, 200, me.body);
		assert.equal(me.json().wallet.balance, "1000");

		const packSettings = await app.inject({ method: "GET", url: "/packs", headers: { cookie } });
		assert.equal(packSettings.statusCode, 200, packSettings.body);
		assert.equal(packSettings.json().dropRates.LEGENDARY, 0.45);
		assert.equal(packSettings.json().dropRates.MYTHIC, 0.05);

		const registeredUser = await prisma.user.findUniqueOrThrow({ where: { email: `player-${suffix}@example.com` } });
		const maxBalance = Number(packSettings.json().max);
		const maxedAt = new Date(Date.now() - 123_456);
		await prisma.user.update({ where: { id: registeredUser.id }, data: { packCount: maxBalance, lastPackGenerationAt: maxedAt } });
		const maxedBalance = await app.inject({ method: "GET", url: "/packs", headers: { cookie } });
		assert.equal(maxedBalance.statusCode, 200, maxedBalance.body);
		assert.equal(maxedBalance.json().count, maxBalance);
		const afterMaxRead = await prisma.user.findUniqueOrThrow({
			where: { id: registeredUser.id },
			select: { lastPackGenerationAt: true },
		});
		assert.equal(afterMaxRead.lastPackGenerationAt.getTime(), maxedAt.getTime(), "reading a full pack balance must not rewrite the user row");

		const key = randomUUID();
		const first = await app.inject({ method: "POST", url: "/packs/open", headers: { cookie, "idempotency-key": key } });
		assert.equal(first.statusCode, 200, first.body);
		const firstBody = first.json();
		assert.equal(firstBody.cards.length, 5);
		assert.equal(firstBody.packBalance.count, maxBalance - 1);
		assert.equal(firstBody.packBalance.max, maxBalance);
		assert.ok(firstBody.packBalance.nextPackAt);
		assert.equal(
			new Set(firstBody.cards.map((card: { definition: { id: string } }) => card.definition.id)).size,
			5,
			"a pack should not repeat a card while five definitions exist"
		);

		const replay = await app.inject({ method: "POST", url: "/packs/open", headers: { cookie, "idempotency-key": key } });
		assert.equal(replay.statusCode, 200, replay.body);
		assert.equal(replay.json().id, firstBody.id);
		assert.equal(await prisma.packOpening.count({ where: { idempotencyKey: key } }), 1);

		const concurrentKey = randomUUID();
		const [concurrentA, concurrentB] = await Promise.all([
			app.inject({ method: "POST", url: "/packs/open", headers: { cookie, "idempotency-key": concurrentKey } }),
			app.inject({ method: "POST", url: "/packs/open", headers: { cookie, "idempotency-key": concurrentKey } }),
		]);
		assert.equal(concurrentA.statusCode, 200, concurrentA.body);
		assert.equal(concurrentB.statusCode, 200, concurrentB.body);
		assert.equal(concurrentA.json().id, concurrentB.json().id);
		assert.equal(await prisma.packOpening.count({ where: { idempotencyKey: concurrentKey } }), 1);
		assert.equal(await prisma.gameEvent.count({ where: { idempotencyKey: `pack-open:${concurrentA.json().id}` } }), 1);
	} finally {
		const user = await prisma.user.findUnique({ where: { email: `player-${suffix}@example.com` } });
		if (user) {
			await prisma.packOpening.deleteMany({ where: { userId: user.id } });
			await prisma.walletTransaction.deleteMany({ where: { wallet: { userId: user.id } } });
			await prisma.user.delete({ where: { id: user.id } });
		}
		await prisma.cardDefinition.delete({ where: { id: definition.id } }).catch(() => undefined);
		await prisma.wikipediaArticle.delete({ where: { id: article.id } }).catch(() => undefined);
		for (const { extra, card } of extras) {
			await prisma.cardDefinition.delete({ where: { id: card.id } }).catch(() => undefined);
			await prisma.wikipediaArticle.delete({ where: { id: extra.id } }).catch(() => undefined);
		}
		await app.close();
	}
});

test("playable pack predicate requires a description, not an image", async () => {
	const suffix = randomUUID().slice(0, 8);
	const basePageId = BigInt(Date.now()) * 10_000n + BigInt(Math.floor(Math.random() * 1000));
	const articles = await Promise.all([
		prisma.wikipediaArticle.create({
			data: {
				pageId: basePageId,
				title: `Playable ${suffix}`,
				normalizedTitle: `playable ${suffix}`,
				url: `https://fr.wikipedia.org/wiki/Playable_${suffix}`,
				imageUrl: "https://upload.wikimedia.org/playable.jpg",
				description: "Article valide avec contenu encyclopédique.",
				extract: "Article valide avec suffisamment de contenu encyclopédique pour être utilisé comme carte WikiCard dans le catalogue actif.",
				articleLength: 2_000,
			},
		}),
		prisma.wikipediaArticle.create({
			data: {
				pageId: basePageId + 1n,
				title: `No image ${suffix}`,
				normalizedTitle: `no image ${suffix}`,
				url: `https://fr.wikipedia.org/wiki/No_image_${suffix}`,
				imageUrl: null,
				description: "Article sans image mais avec une description.",
				extract: "Article historiquement importé sans image mais avec une description complète pour pouvoir sortir dans un paquet de cartes.",
				articleLength: 2_000,
			},
		}),
		prisma.wikipediaArticle.create({
			data: {
				pageId: basePageId + 2n,
				title: `Override ${suffix}`,
				normalizedTitle: `override ${suffix}`,
				url: `https://fr.wikipedia.org/wiki/Override_${suffix}`,
				imageUrl: null,
				description: "Article sans image Wikipédia avec description.",
				extract: "Article sans image Wikipédia mais disposant d'une image administrateur explicite et donc encore jouable dans les packs.",
				articleLength: 2_000,
			},
		}),
		prisma.wikipediaArticle.create({
			data: {
				pageId: basePageId + 3n,
				title: `Too short ${suffix}`,
				normalizedTitle: `too short ${suffix}`,
				url: `https://fr.wikipedia.org/wiki/Too_short_${suffix}`,
				imageUrl: "https://upload.wikimedia.org/short.jpg",
				description: "Article trop court.",
				extract: "Texte non vide mais article trop court pour constituer une carte jouable de qualité.",
				articleLength: 120,
			},
		}),
		prisma.wikipediaArticle.create({
			data: {
				pageId: basePageId + 4n,
				title: `No description ${suffix}`,
				normalizedTitle: `no description ${suffix}`,
				url: `https://fr.wikipedia.org/wiki/No_description_${suffix}`,
				imageUrl: "https://upload.wikimedia.org/illustrated.jpg",
				description: null,
				extract: null,
				articleLength: 2_000,
			},
		}),
	]);
	const cards = await Promise.all(
		articles.map((article, index) =>
			prisma.cardDefinition.create({
				data: {
					wikipediaArticleId: article.id,
					rarity: "BASIC",
					rarityScore: 0.1,
					rarityVersion: "test",
					rarityFactors: {},
					attack: 1000,
					defense: 1000,
					power: 1000,
					statsVersion: "test",
					baseValue: 100n,
					marketValue: 100n,
					active: true,
					...(index === 2 ? { imageOverrideUrl: "https://cdn.example.com/override.jpg" } : {}),
				},
			})
		)
	);

	try {
		const playableCardWhere = (packService as any).playableCardWhere;
		assert.equal(typeof playableCardWhere, "function");
		const rows = await prisma.cardDefinition.findMany({ where: { AND: [playableCardWhere(), { id: { in: cards.map((card) => card.id) } }] }, select: { id: true } });
		const ids = new Set(rows.map((row) => row.id));
		assert.equal(ids.has(cards[0]!.id), true);
		assert.equal(ids.has(cards[1]!.id), true, "a described article without an image remains playable");
		assert.equal(ids.has(cards[2]!.id), true);
		assert.equal(ids.has(cards[3]!.id), false, "short legacy articles must not be pack-playable");
		assert.equal(ids.has(cards[4]!.id), false, "an illustrated article without a description is not playable");
	} finally {
		await prisma.cardDefinition.deleteMany({ where: { id: { in: cards.map((card) => card.id) } } });
		await prisma.wikipediaArticle.deleteMany({ where: { id: { in: articles.map((article) => article.id) } } });
	}
});
