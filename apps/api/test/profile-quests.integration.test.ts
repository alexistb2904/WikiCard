import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { buildApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { recordGameEvent, synchronizeCollectionQuests } from "../src/services/quest.service.js";
import { captchaProof } from "./auth-test-helpers.js";

const password = "correct-horse-battery-staple";
const app = await buildApp({ enableRealtime: false });
test.after(async () => {
	await app.close();
});

test("profile settings require credentials and procedural quest pays credits once", async () => {
	const suffix = randomUUID().slice(0, 8);
	const email = `profile-${suffix}@example.com`;
	const proof = await captchaProof(app, "register");
	const registered = await app.inject({ method: "POST", url: "/auth/register", payload: { email, username: `profile_${suffix}`, password, ageConfirmed: true, ...proof } });
	assert.equal(registered.statusCode, 201, registered.body);
	const cookie = String(registered.headers["set-cookie"]).split(";", 1)[0];
	const userId = registered.json().id as string;
	try {
		const rename = await app.inject({ method: "PATCH", url: "/me/username", headers: { cookie }, payload: { username: `renamed_${suffix}` } });
		assert.equal(rename.statusCode, 200, rename.body);
		assert.equal((await app.inject({ method: "GET", url: "/me", headers: { cookie } })).json().username, `renamed_${suffix}`);

		const denied = await app.inject({
			method: "PATCH",
			url: "/me/password",
			headers: { cookie },
			payload: { currentPassword: "wrong", newPassword: "new-correct-horse-battery" },
		});
		assert.equal(denied.statusCode, 403);
		const changed = await app.inject({
			method: "PATCH",
			url: "/me/password",
			headers: { cookie },
			payload: { currentPassword: password, newPassword: "new-correct-horse-battery" },
		});
		assert.equal(changed.statusCode, 200, changed.body);

		const passkeyDenied = await app.inject({ method: "POST", url: "/me/passkeys/options", headers: { cookie }, payload: { password } });
		assert.equal(passkeyDenied.statusCode, 403);
		const passkeyOptions = await app.inject({ method: "POST", url: "/me/passkeys/options", headers: { cookie }, payload: { password: "new-correct-horse-battery" } });
		assert.equal(passkeyOptions.statusCode, 200, passkeyOptions.body);
		assert.ok(passkeyOptions.json().options.challenge);
		const malformedPasskey = await app.inject({
			method: "POST",
			url: "/me/passkeys/verify",
			headers: { cookie },
			payload: { flowId: passkeyOptions.json().flowId, response: { id: "invalid", response: {} } },
		});
		assert.equal(malformedPasskey.statusCode, 400);
		assert.equal(
			(
				await app.inject({
					method: "POST",
					url: "/me/passkeys/verify",
					headers: { cookie },
					payload: { flowId: passkeyOptions.json().flowId, response: { id: "invalid", response: {} } },
				})
			).statusCode,
			400
		);

		const quests = await app.inject({ method: "GET", url: "/quests", headers: { cookie } });
		assert.equal(quests.statusCode, 200, quests.body);
		assert.equal(quests.json().length, 16);
		const quest = quests.json()[0] as { id: string; eventType: string; target: number; creditReward: string; metadata: { rarity?: string } };
		const key = `profile-quest:${randomUUID()}`;
		const event = { userId, eventType: quest.eventType, amount: quest.target, idempotencyKey: key, metadata: quest.metadata };
		await recordGameEvent(event);
		await recordGameEvent(event);
		const refreshed = await app.inject({ method: "GET", url: "/quests", headers: { cookie } });
		const progress = refreshed.json().find((item: { id: string }) => item.id === quest.id).progress[0];
		assert.equal(progress.status, "COMPLETED");
		assert.equal(progress.progress, quest.target);
		const claimed = await app.inject({ method: "POST", url: `/quests/${progress.id}/claim`, headers: { cookie } });
		assert.equal(claimed.statusCode, 200, claimed.body);
		assert.equal((await app.inject({ method: "POST", url: `/quests/${progress.id}/claim`, headers: { cookie } })).statusCode, 409);
		assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId } })).balance, 1000n + BigInt(quest.creditReward));

		assert.equal((await app.inject({ method: "DELETE", url: "/me", headers: { cookie }, payload: { password } })).statusCode, 403);
		assert.equal((await app.inject({ method: "DELETE", url: "/me", headers: { cookie }, payload: { password: "new-correct-horse-battery" } })).statusCode, 200);
		assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).status, "DELETED");
	} finally {
		await prisma.walletTransaction.deleteMany({ where: { wallet: { userId } } });
		await prisma.user.delete({ where: { id: userId } });
	}
});

test("claiming a completed quest restores a missing wallet", async () => {
	const suffix = randomUUID().slice(0, 8);
	const email = `questwallet-${suffix}@example.com`;
	const proof = await captchaProof(app, "register");
	const registered = await app.inject({ method: "POST", url: "/auth/register", remoteAddress: `198.51.100.${Math.max(1, parseInt(suffix.slice(0, 2), 16))}`, payload: { email, username: `questwallet_${suffix}`, password, ageConfirmed: true, ...proof } });
	assert.equal(registered.statusCode, 201, registered.body);
	const cookie = String(registered.headers["set-cookie"]).split(";", 1)[0];
	const userId = registered.json().id as string;
	try {
		const quests = await app.inject({ method: "GET", url: "/quests", headers: { cookie } });
		assert.equal(quests.statusCode, 200, quests.body);
		const quest = (quests.json() as Array<{ id: string; eventType: string; cadence: string; target: number; creditReward: string; metadata: { rarity?: string } }>).find((item) => item.cadence !== "ACHIEVEMENT" && BigInt(item.creditReward) > 0n);
		assert.ok(quest);
		await recordGameEvent({ userId, eventType: quest.eventType, amount: quest.target, idempotencyKey: `questwallet:${randomUUID()}`, metadata: quest.metadata });
		const refreshed = await app.inject({ method: "GET", url: "/quests", headers: { cookie } });
		const progress = refreshed.json().find((item: { id: string }) => item.id === quest.id).progress[0];
		assert.equal(progress.status, "COMPLETED");
		await prisma.walletTransaction.deleteMany({ where: { wallet: { userId } } });
		await prisma.wallet.delete({ where: { userId } });
		const claimed = await app.inject({ method: "POST", url: `/quests/${progress.id}/claim`, headers: { cookie } });
		assert.equal(claimed.statusCode, 200, claimed.body);
		assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId } })).balance, BigInt(quest.creditReward));
	} finally {
		await prisma.walletTransaction.deleteMany({ where: { wallet: { userId } } });
		await prisma.user.delete({ where: { id: userId } });
	}
});


test("permanent collection quest counts unique cards and pays large rewards as bonus packs", async () => {
	const suffix = randomUUID().slice(0, 8);
	const proof = await captchaProof(app, "register");
	const registered = await app.inject({
		method: "POST",
		url: "/auth/register",
		remoteAddress: `203.0.113.${Math.max(1, parseInt(suffix.slice(0, 2), 16))}`,
		payload: { email: `collector-${suffix}@example.com`, username: `collector_${suffix}`, password, ageConfirmed: true, ...proof },
	});
	assert.equal(registered.statusCode, 201, registered.body);
	const cookie = String(registered.headers["set-cookie"]).split(";", 1)[0];
	const userId = registered.json().id as string;
	const articles = [];
	const definitions = [];
	for (const index of [1, 2]) {
		const article = await prisma.wikipediaArticle.create({
			data: {
				pageId: BigInt(Date.now()) * 100_000n + BigInt(parseInt(suffix, 16)) + BigInt(index),
				title: `Permanent collection ${suffix} ${index}`,
				normalizedTitle: `permanent-collection-${suffix}-${index}`,
				description: "Carte de test collection",
				extract: "Contenu jouable de test",
				url: `https://fr.wikipedia.org/wiki/Permanent_collection_${suffix}_${index}`,
				articleLength: 1000,
			},
		});
		articles.push(article);
		definitions.push(await prisma.cardDefinition.create({
			data: {
				wikipediaArticleId: article.id,
				rarity: "MYTHIC",
				rarityScore: 100,
				rarityVersion: "test",
				rarityFactors: {},
				attack: 999,
				defense: 999,
				power: 999,
				statsVersion: "test",
				baseValue: 1n,
				marketValue: 1n,
			},
		}));
	}
	const quest = await prisma.quest.create({
		data: {
			key: `test-permanent-collection-${suffix}`,
			title: "Collection mythique test",
			description: "Posséder deux mythiques distinctes.",
			cadence: "ACHIEVEMENT",
			eventType: "COLLECT_RARITY_SET",
			target: 2,
			creditReward: 10_000n,
			xpReward: 1_000,
			packReward: 25,
			metadata: { collectionScope: "RARITY", rarity: "MYTHIC" },
		},
	});
	try {
		await prisma.cardInstance.createMany({
			data: [
				{ ownerId: userId, cardDefinitionId: definitions[0]!.id },
				{ ownerId: userId, cardDefinitionId: definitions[0]!.id },
			],
		});
		assert.equal(
			(await prisma.userCardDefinitionStat.findUniqueOrThrow({ where: { userId_cardDefinitionId: { userId, cardDefinitionId: definitions[0]!.id } } })).copyCount,
			2
		);
		assert.equal((await prisma.userCollectionRarityStat.findUniqueOrThrow({ where: { userId_rarity: { userId, rarity: "MYTHIC" } } })).distinctCount, 1);
		await synchronizeCollectionQuests(userId);
		let progress = await prisma.questProgress.findFirstOrThrow({ where: { userId, questId: quest.id } });
		assert.equal(progress.progress, 1, "duplicate copies must count once");
		assert.equal(progress.status, "ACTIVE");
		await prisma.cardInstance.create({ data: { ownerId: userId, cardDefinitionId: definitions[1]!.id } });
		assert.equal((await prisma.userCollectionRarityStat.findUniqueOrThrow({ where: { userId_rarity: { userId, rarity: "MYTHIC" } } })).distinctCount, 2);
		await synchronizeCollectionQuests(userId);
		progress = await prisma.questProgress.findFirstOrThrow({ where: { userId, questId: quest.id } });
		assert.equal(progress.progress, 2);
		assert.equal(progress.status, "COMPLETED");
		const before = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { bonusPackCount: true } });
		const claimed = await app.inject({ method: "POST", url: `/quests/${progress.id}/claim`, headers: { cookie } });
		assert.equal(claimed.statusCode, 200, claimed.body);
		const after = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { bonusPackCount: true, xp: true } });
		assert.equal(after.bonusPackCount, before.bonusPackCount + 25);
		assert.ok(after.xp >= 1_000);
	} finally {
		await prisma.walletTransaction.deleteMany({ where: { wallet: { userId } } });
		await prisma.questProgress.deleteMany({ where: { questId: quest.id } });
		await prisma.quest.delete({ where: { id: quest.id } });
		await prisma.cardInstance.deleteMany({ where: { ownerId: userId, cardDefinitionId: { in: definitions.map((definition) => definition.id) } } });
		await prisma.cardDefinition.deleteMany({ where: { id: { in: definitions.map((definition) => definition.id) } } });
		await prisma.wikipediaArticle.deleteMany({ where: { id: { in: articles.map((article) => article.id) } } });
		await prisma.user.delete({ where: { id: userId } });
	}
});

