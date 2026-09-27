import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

test("arena persists sealed actions, resolves concurrent requests, Scouts safely, and advances after AFK", { skip: !process.env.DATABASE_URL || !process.env.REDIS_URL }, async () => {
	const [{ prisma }, { redis, bullConnection }, arena, battleService] = await Promise.all([
		import("../src/lib/prisma.js"), import("../src/lib/redis.js"), import("../src/services/arena.service.js"), import("../src/services/battle.service.js"),
	]);
	const suffix = randomUUID().slice(0, 8);
	const users = await Promise.all(["alice", "bob"].map((name) => prisma.user.create({ data: { email: `${name}-${suffix}@example.com`, username: `${name}_${suffix}`, passwordHash: "test" } })));
	const articles = [];
	const definitions = [];
	const decks = [];
	const cards: string[][] = [[], []];
	let battleId: string | null = null;
	try {
		for (let index = 0; index < 10; index++) {
			const article = await prisma.wikipediaArticle.create({ data: { pageId: BigInt(Date.now()) * 100_000n + BigInt(index), title: `Arena ${index} ${suffix}`, normalizedTitle: `arena-${index}-${suffix}`, url: `https://fr.wikipedia.org/wiki/Arena_${index}` } });
			articles.push(article);
			const definition = await prisma.cardDefinition.create({ data: { wikipediaArticleId: article.id, rarity: "BASIC", rarityScore: 0, rarityVersion: "test", rarityFactors: {}, attack: index < 5 ? 100 : 60, defense: index < 5 ? 100 : 60, power: index < 5 ? 100 : 60, statsVersion: "test", baseValue: 1n, marketValue: 1n } });
			definitions.push(definition);
			const owner = index < 5 ? 0 : 1;
			const card = await prisma.cardInstance.create({ data: { ownerId: users[owner]!.id, cardDefinitionId: definition.id, status: "IN_DECK" } });
			cards[owner]!.push(card.id);
		}
		for (const owner of [0, 1]) {
			const deck = await prisma.deck.create({ data: { userId: users[owner]!.id, name: `Arena ${owner}`, cards: { create: cards[owner]!.map((cardInstanceId, slot) => ({ cardInstanceId, slot })) } } });
			decks.push(deck);
		}
		const challenge = await battleService.createBattleChallenge({ challengerId: users[0]!.id, opponentUsername: users[1]!.username, deckId: decks[0]!.id });
		battleId = challenge.id;
		await battleService.acceptBattle({ battleId, userId: users[1]!.id, deckId: decks[1]!.id });
		const beforeBriefing = await arena.getArenaSnapshot(battleId, users[0]!.id);
		assert.equal(beforeBriefing.phase, "BRIEFING");
		assert.equal(beforeBriefing.deadline, null);
		const alice = { battleId, userId: users[0]!.id, turn: 1, cardInstanceId: cards[0]![0]!, zone: "LEFT" as const };
		await assert.rejects(arena.submitArenaAction(alice), /rules/);
		const aliceReady = await arena.readyArenaBattle({ battleId, userId: users[0]!.id });
		assert.equal(aliceReady.started, false);
		const waitingBriefing = await arena.getArenaSnapshot(battleId, users[0]!.id);
		assert.equal(waitingBriefing.briefing.ownReady, true);
		assert.equal(waitingBriefing.briefing.opponentReady, false);
		await arena.submitArenaAction(alice);
		await arena.submitArenaAction(alice); // idempotent replay during briefing
		const preplayed = await arena.getArenaSnapshot(battleId, users[0]!.id);
		assert.equal(preplayed.phase, "BRIEFING");
		assert.equal(preplayed.deadline, null);
		assert.equal(preplayed.ownAction?.cardInstanceId, cards[0]![0]);
		const sealed = await arena.getArenaSnapshot(battleId, users[1]!.id);
		assert.equal(sealed.opponentReady, true);
		assert.doesNotMatch(JSON.stringify(sealed), new RegExp(cards[0]![0]!));
		const bobReady = await arena.readyArenaBattle({ battleId, userId: users[1]!.id });
		assert.equal(bobReady.started, true);
		assert.ok(bobReady.deadline);
		assert.ok(new Date(bobReady.deadline!).getTime() - Date.now() > 55_000);
		const started = await arena.getArenaSnapshot(battleId, users[0]!.id);
		assert.equal(started.phase, "LOCKED");
		assert.ok(started.deadline);
		const invalid = { battleId, userId: users[1]!.id, turn: 1, cardInstanceId: randomUUID(), zone: "LEFT" as const };
		await assert.rejects(arena.submitArenaAction(invalid), /deck/);
		await assert.rejects(arena.submitArenaAction({ ...invalid, cardInstanceId: cards[1]![0]!, zone: "UP" as any }), /zone/);
		await assert.rejects(arena.submitArenaAction({ ...invalid, userId: randomUUID(), cardInstanceId: cards[0]![0]! }), /private/);
		await assert.rejects(arena.submitArenaAction({ ...alice, cardInstanceId: cards[0]![1]! }), /locked/);
		const bob = { ...invalid, cardInstanceId: cards[1]![0]!, zone: "RIGHT" as const };
		await arena.submitArenaAction(bob);
		assert.equal(await prisma.battleTurn.count({ where: { battleId, turn: 1 } }), 1);
		await assert.rejects(arena.submitArenaAction(alice), /sequence/);
		await arena.scoutArena({ battleId, userId: users[0]!.id, turn: 2 });
		await arena.scoutArena({ battleId, userId: users[0]!.id, turn: 2 });
		const afterScout = await arena.getArenaSnapshot(battleId, users[0]!.id);
		assert.equal(afterScout.focus, 2);
		assert.equal(afterScout.scoutZone, null);
		const opponentAfterScout = await arena.getArenaSnapshot(battleId, users[1]!.id);
		assert.equal(opponentAfterScout.scoutUsed, false);
		assert.equal(opponentAfterScout.scoutZone, null);
		const secondBob = { ...bob, turn: 2, cardInstanceId: cards[1]![1]! };
		await arena.submitArenaAction(secondBob);
		const revealed = await arena.getArenaSnapshot(battleId, users[0]!.id);
		assert.equal(revealed.scoutZone, "RIGHT");
		assert.doesNotMatch(JSON.stringify(revealed), new RegExp(cards[1]![1]!));
		await assert.rejects(arena.submitArenaAction({ ...alice, turn: 2, cardInstanceId: cards[0]![1]!, focus: { type: "BOOST" } }), /one Focus/);
		await assert.rejects(arena.submitArenaAction({ ...alice, turn: 2, cardInstanceId: cards[0]![1]!, focus: { type: "MOVE", cardId: cards[0]![0]!, to: "RIGHT" } }), /one Focus/);
		await arena.submitArenaAction({ ...alice, turn: 2, cardInstanceId: cards[0]![1]! });
		await prisma.battle.update({ where: { id: battleId }, data: { turnDeadline: new Date(Date.now() - 1_000) } });
		await Promise.all([arena.settleOverdueArena(battleId), arena.settleOverdueArena(battleId)]);
		assert.equal(await prisma.battleTurn.count({ where: { battleId, turn: 3 } }), 1);
		assert.equal(await prisma.battleArenaAction.count({ where: { battleId, turn: 3, automatic: true } }), 2);
		const resumed = await arena.getArenaSnapshot(battleId, users[0]!.id);
		assert.equal(resumed.turn, 4);
		assert.equal(resumed.board.length, 6);
		for (const turn of [4, 5]) {
			await prisma.battle.update({ where: { id: battleId }, data: { turnDeadline: new Date(Date.now() - 1_000) } });
			await arena.settleOverdueArena(battleId);
			assert.equal(await prisma.battleTurn.count({ where: { battleId, turn } }), 1);
		}
		const finished = await prisma.battle.findUniqueOrThrow({ where: { id: battleId } });
		assert.equal(finished.status, "COMPLETED");
		assert.equal(finished.winnerId, users[0]!.id);
		assert.equal((await arena.getArenaSnapshot(battleId, users[0]!.id)).board.length, 10);
	} finally {
		if (battleId) await prisma.battle.delete({ where: { id: battleId } });
		await prisma.deck.deleteMany({ where: { id: { in: decks.map((deck) => deck.id) } } });
		await prisma.cardInstance.deleteMany({ where: { id: { in: cards.flat() } } });
		await prisma.cardDefinition.deleteMany({ where: { id: { in: definitions.map((definition) => definition.id) } } });
		await prisma.wikipediaArticle.deleteMany({ where: { id: { in: articles.map((article) => article.id) } } });
		await prisma.user.deleteMany({ where: { id: { in: users.map((user) => user.id) } } });
		await Promise.allSettled([redis.quit(), bullConnection.quit(), prisma.$disconnect()]);
	}
});
