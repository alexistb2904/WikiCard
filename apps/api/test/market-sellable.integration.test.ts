import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { buildApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { hashToken } from "../src/lib/security.js";

const app = await buildApp({ enableRealtime: false });
test.after(async () => {
	await app.close();
});

test("sellable cards search, filter and sort before pagination", async () => {
	const suffix = randomUUID().slice(0, 8);
	const token = randomUUID();
	const user = await prisma.user.create({ data: { email: `sellable-${suffix}@example.com`, username: `sellable_${suffix}`, passwordHash: "test" } });
	const now = Date.now();
	const articles = await Promise.all(
		["Alpha", "Bravo", "Charlie"].map((name, index) =>
			prisma.wikipediaArticle.create({
				data: {
					pageId: BigInt(now) * 100_000n + BigInt(index),
					title: `${name} ${suffix}`,
					normalizedTitle: `${name.toLowerCase()} ${suffix}`,
					url: `https://fr.wikipedia.org/wiki/${name}_${suffix}`,
				},
			})
		)
	);
	const definitions = await Promise.all(
		articles.map((article, index) =>
			prisma.cardDefinition.create({
				data: {
					wikipediaArticleId: article.id,
					rarity: index === 1 ? "RARE" : "BASIC",
					rarityScore: 0.1,
					rarityVersion: "test",
					rarityFactors: {},
					attack: 100 + index,
					defense: 100,
					power: 100,
					statsVersion: "test",
					baseValue: BigInt(index + 1),
					marketValue: BigInt((index + 1) * 100),
				},
			})
		)
	);
	try {
		await prisma.session.create({
			data: {
				userId: user.id,
				accessTokenHash: hashToken(token),
				refreshTokenHash: hashToken(randomUUID()),
				expiresAt: new Date(now + 60_000),
				refreshExpiresAt: new Date(now + 60_000),
			},
		});
		await prisma.cardInstance.createMany({
			data: [
				{ ownerId: user.id, cardDefinitionId: definitions[0]!.id },
				{ ownerId: user.id, cardDefinitionId: definitions[1]!.id },
				{ ownerId: user.id, cardDefinitionId: definitions[1]!.id },
				{ ownerId: user.id, cardDefinitionId: definitions[2]!.id, status: "LOCKED" },
			],
		});
		const get = async (params: string) => {
			const response = await app.inject({ method: "GET", url: `/market/sellable?${params}`, headers: { cookie: `wikicard_session=${token}` } });
			assert.equal(response.statusCode, 200, response.body);
			return response.json() as { total: number; pages: number; items: Array<{ definition: { id: string; marketValue: string }; count: number }> };
		};
		const first = await get("sort=name&direction=asc&limit=1&page=1");
		assert.equal(first.total, 2);
		assert.equal(first.pages, 2);
		assert.equal(first.items[0]?.definition.id, definitions[0]!.id);
		const second = await get("sort=name&direction=asc&limit=1&page=2");
		assert.equal(second.items[0]?.definition.id, definitions[1]!.id);
		assert.equal(second.items[0]?.count, 2);
		const descending = await get("sort=value&direction=desc&limit=1&page=1");
		assert.equal(descending.items[0]?.definition.marketValue, "200");
		const filtered = await get(`q=${encodeURIComponent(suffix)}&rarity=RARE&sort=rarity&direction=asc`);
		assert.equal(filtered.total, 1);
		assert.equal(filtered.items[0]?.definition.id, definitions[1]!.id);
		const searched = await get("q=alpha");
		assert.equal(searched.total, 1);
		assert.equal(searched.items[0]?.definition.id, definitions[0]!.id);
	} finally {
		await prisma.user.delete({ where: { id: user.id } });
		await prisma.cardDefinition.deleteMany({ where: { id: { in: definitions.map((definition) => definition.id) } } });
		await prisma.wikipediaArticle.deleteMany({ where: { id: { in: articles.map((article) => article.id) } } });
	}
});
