import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { prisma } from "../src/lib/prisma.js";
import { guildWeekPeriod, recordGuildBattleWin } from "../src/services/guild-competition.service.js";

test("guild battle points count external wins, ignore same-guild wins, and stay idempotent", async () => {
	const suffix = randomUUID().slice(0, 8);
	const winner = await prisma.user.create({
		data: { email: `guild-winner-${suffix}@example.com`, username: `gw_${suffix}`, passwordHash: "test" },
	});
	const teammate = await prisma.user.create({
		data: { email: `guild-mate-${suffix}@example.com`, username: `gm_${suffix}`, passwordHash: "test" },
	});
	const outsider = await prisma.user.create({
		data: { email: `guild-out-${suffix}@example.com`, username: `go_${suffix}`, passwordHash: "test" },
	});
	const guild = await prisma.guild.create({
		data: {
			ownerId: winner.id,
			name: `Guild battle test ${suffix}`,
			tag: `G${suffix.slice(0, 5)}`.toUpperCase(),
			members: {
				create: [
					{ userId: winner.id, role: "OWNER" },
					{ userId: teammate.id, role: "MEMBER" },
				],
			},
		},
	});

	const now = new Date("2026-09-25T10:00:00.000Z");
	const sameGuildBattleId = randomUUID();
	const externalBattleId = randomUUID();

	try {
		const sameGuild = await recordGuildBattleWin({
			winnerUserId: winner.id,
			loserUserId: teammate.id,
			battleId: sameGuildBattleId,
			now,
		});
		assert.deepEqual(sameGuild, { counted: false, reason: "same-guild-battle", guildId: guild.id });

		const external = await recordGuildBattleWin({
			winnerUserId: winner.id,
			loserUserId: outsider.id,
			battleId: externalBattleId,
			now,
		});
		assert.equal(external.counted, true);
		assert.equal(external.reason, "counted");
		assert.equal(external.guildId, guild.id);

		const duplicate = await recordGuildBattleWin({
			winnerUserId: winner.id,
			loserUserId: outsider.id,
			battleId: externalBattleId,
			now,
		});
		assert.equal(duplicate.counted, false);
		assert.equal(duplicate.reason, "duplicate");

		const period = guildWeekPeriod(now);
		const score = await prisma.guildWeeklyScore.findUniqueOrThrow({
			where: { guildId_periodKey: { guildId: guild.id, periodKey: period.key } },
		});
		assert.equal(score.victoryCount, 1);
		assert.equal(score.victoryPoints, 10);
		assert.equal(score.totalPoints, 10);

		const battleEvents = await prisma.guildPointEvent.findMany({
			where: { guildId: guild.id, type: "BATTLE_WIN" },
		});
		assert.equal(battleEvents.length, 1);
		assert.equal(battleEvents[0]?.idempotencyKey, `guild-battle-win:${externalBattleId}`);
	} finally {
		await prisma.guild.delete({ where: { id: guild.id } });
		await prisma.user.deleteMany({ where: { id: { in: [winner.id, teammate.id, outsider.id] } } });
	}
});
