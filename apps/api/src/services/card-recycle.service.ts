import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";

const RECYCLE_REWARD = 1n;
const RECYCLE_ORIGIN = "CardRecycle";

type Tx = Prisma.TransactionClient;

function conflict(message: string, statusCode = 409) {
	return Object.assign(new Error(message), { statusCode });
}

async function replayResult(tx: Tx, userId: string, cardInstanceId: string, idempotencyKey: string) {
	const existing = await tx.walletTransaction.findUnique({
		where: { idempotencyKey },
		include: { wallet: { select: { userId: true } } },
	});
	if (!existing) return null;
	if (existing.wallet.userId !== userId || existing.originType !== RECYCLE_ORIGIN || existing.originId !== cardInstanceId) {
		throw conflict("Idempotency key already used");
	}
	return {
		ok: true as const,
		cardInstanceId,
		reward: existing.amount,
		balance: existing.balanceAfter,
		replayed: true,
	};
}

export async function recycleCard(input: { userId: string; cardInstanceId: string; idempotencyKey: string }) {
	return prisma.$transaction(async (tx) => {
		const initialReplay = await replayResult(tx, input.userId, input.cardInstanceId, input.idempotencyKey);
		if (initialReplay) return initialReplay;

		const locked = await tx.$queryRaw<Array<{ id: string }>>`
			SELECT id FROM "CardInstance" WHERE id = ${input.cardInstanceId}::uuid FOR UPDATE
		`;
		if (!locked.length) {
			const concurrentReplay = await replayResult(tx, input.userId, input.cardInstanceId, input.idempotencyKey);
			if (concurrentReplay) return concurrentReplay;
			throw conflict("Card not found", 404);
		}

		const card = await tx.cardInstance.findUnique({
			where: { id: input.cardInstanceId },
			include: {
				auction: { select: { id: true } },
				deckCard: { select: { id: true } },
				showcaseSlot: { select: { id: true } },
				tradeItems: { select: { id: true }, take: 1 },
				guildCardGifts: { select: { id: true }, take: 1 },
			},
		});
		if (!card) throw conflict("Card not found", 404);
		if (card.ownerId !== input.userId) throw conflict("Card does not belong to you", 403);
		if (card.status !== "AVAILABLE") throw conflict("Card is not available for recycling");
		if (card.deckCard || card.auction || card.showcaseSlot || card.tradeItems.length || card.guildCardGifts.length) {
			throw conflict("Card is linked to another feature and cannot be recycled");
		}

		await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${input.userId}::uuid FOR UPDATE`;
		await tx.wallet.upsert({ where: { userId: input.userId }, create: { userId: input.userId }, update: {} });
		await tx.$queryRaw`SELECT id FROM "Wallet" WHERE "userId" = ${input.userId}::uuid FOR UPDATE`;
		const replayAfterWalletLock = await replayResult(tx, input.userId, input.cardInstanceId, input.idempotencyKey);
		if (replayAfterWalletLock) return replayAfterWalletLock;

		const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId: input.userId } });
		const balanceAfter = wallet.balance + RECYCLE_REWARD;

		await tx.wallet.update({
			where: { id: wallet.id },
			data: { balance: balanceAfter, version: { increment: 1 } },
		});
		await tx.walletTransaction.create({
			data: {
				walletId: wallet.id,
				amount: RECYCLE_REWARD,
				balanceBefore: wallet.balance,
				balanceAfter,
				type: "SYSTEM_REWARD",
				originType: RECYCLE_ORIGIN,
				originId: card.id,
				idempotencyKey: input.idempotencyKey,
				metadata: {
					cardDefinitionId: card.cardDefinitionId,
					serialNumber: card.serialNumber.toString(),
					reason: "PACK_SUMMARY_RECYCLE",
				},
			},
		});
		await tx.cardInstance.delete({ where: { id: card.id } });

		return {
			ok: true as const,
			cardInstanceId: card.id,
			reward: RECYCLE_REWARD,
			balance: balanceAfter,
			replayed: false,
		};
	});
}
