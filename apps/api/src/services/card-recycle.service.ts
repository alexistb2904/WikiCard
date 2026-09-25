import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { getRuntimeGameConfig } from "./config.service.js";
const RECYCLE_ORIGIN = "CardRecycle";

type Tx = Prisma.TransactionClient;
type RecycleStats = { attack: number; defense: number; power: number };
type RecycleRewardConfig = { minCredits: number; maxCredits: number; statDivisor: number };
type RecycleLinks = {
	auction: { id: string; status: "ACTIVE" | "ENDED" | "CANCELLED" | "SETTLED" } | null;
	deckCard: { id: string } | null;
	tradeItems: Array<{ id: string; trade: { status: "PENDING_RECIPIENT" | "PENDING_FINAL_CONFIRMATION" | "COMPLETED" | "DECLINED" | "CANCELLED" } }>;
};

export function calculateRecycleReward(stats: RecycleStats, config: RecycleRewardConfig): bigint {
	const safeStat = (value: number) => Math.min(10_000, Math.max(0, Number.isFinite(value) ? value : 0));
	const totalStats = safeStat(stats.attack) + safeStat(stats.defense) + safeStat(stats.power);
	const divisor = Math.max(250, Math.floor(config.statDivisor));
	const minimum = Math.max(1, Math.floor(config.minCredits));
	const maximum = Math.max(minimum, Math.floor(config.maxCredits));
	const reward = minimum + Math.floor(totalStats / divisor);
	return BigInt(Math.min(maximum, Math.max(minimum, reward)));
}

function isRecycleEligible(card: RecycleLinks) {
	const auctionBlocksRecycle = card.auction?.status === "ACTIVE" || card.auction?.status === "ENDED";
	const tradeBlocksRecycle = card.tradeItems.some(
		(item) => item.trade.status === "PENDING_RECIPIENT" || item.trade.status === "PENDING_FINAL_CONFIRMATION"
	);
	return !auctionBlocksRecycle && !card.deckCard && !tradeBlocksRecycle;
}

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

export async function getRecyclePreview(input: { userId: string; cardDefinitionId: string }) {
	const config = await getRuntimeGameConfig();
	const card = await prisma.cardInstance.findFirst({
		where: {
			ownerId: input.userId,
			cardDefinitionId: input.cardDefinitionId,
			status: "AVAILABLE",
			recycledAt: null,
			deckCard: { is: null },
			OR: [
				{ auction: { is: null } },
				{ auction: { is: { status: { in: ["CANCELLED", "SETTLED"] } } } },
			],
			tradeItems: {
				none: { trade: { status: { in: ["PENDING_RECIPIENT", "PENDING_FINAL_CONFIRMATION"] } } },
			},
		},
		orderBy: [{ mintedAt: "desc" }, { id: "desc" }],
		select: {
			id: true,
			serialNumber: true,
			definition: { select: { attack: true, defense: true, power: true } },
		},
	});
	if (!card) throw conflict("Aucun exemplaire libre de cette carte ne peut être recyclé");

	return {
		cardInstanceId: card.id,
		cardDefinitionId: input.cardDefinitionId,
		serialNumber: card.serialNumber,
		reward: calculateRecycleReward(card.definition, config.recycleRewards),
		stats: card.definition,
	};
}

export async function recycleCard(input: { userId: string; cardInstanceId: string; idempotencyKey: string }) {
	const config = await getRuntimeGameConfig();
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
				auction: { select: { id: true, status: true } },
				deckCard: { select: { id: true } },
				tradeItems: { select: { id: true, trade: { select: { status: true } } } },
				definition: { select: { attack: true, defense: true, power: true } },
			},
		});
		if (!card) throw conflict("Card not found", 404);
		if (card.ownerId !== input.userId) throw conflict("Card does not belong to you", 403);
		if (card.status !== "AVAILABLE" || card.recycledAt) throw conflict("Card is not available for recycling");
		if (!isRecycleEligible(card)) {
			throw conflict("Card is linked to another feature and cannot be recycled");
		}
		const reward = calculateRecycleReward(card.definition, config.recycleRewards);

		await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${input.userId}::uuid FOR UPDATE`;
		await tx.wallet.upsert({ where: { userId: input.userId }, create: { userId: input.userId }, update: {} });
		await tx.$queryRaw`SELECT id FROM "Wallet" WHERE "userId" = ${input.userId}::uuid FOR UPDATE`;
		const replayAfterWalletLock = await replayResult(tx, input.userId, input.cardInstanceId, input.idempotencyKey);
		if (replayAfterWalletLock) return replayAfterWalletLock;

		const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId: input.userId } });
		const balanceAfter = wallet.balance + reward;

		await tx.wallet.update({
			where: { id: wallet.id },
			data: { balance: balanceAfter, version: { increment: 1 } },
		});
		await tx.walletTransaction.create({
			data: {
				walletId: wallet.id,
				amount: reward,
				balanceBefore: wallet.balance,
				balanceAfter,
				type: "SYSTEM_REWARD",
				originType: RECYCLE_ORIGIN,
				originId: card.id,
				idempotencyKey: input.idempotencyKey,
				metadata: {
					cardDefinitionId: card.cardDefinitionId,
					serialNumber: card.serialNumber.toString(),
					reason: "CARD_RECYCLE",
					stats: card.definition,
					recycleRewards: config.recycleRewards,
				},
			},
		});
		await tx.profileShowcaseSlot.deleteMany({ where: { cardInstanceId: card.id } });
		await tx.cardInstance.update({
			where: { id: card.id },
			data: { status: "LOCKED", favorite: false, recycledAt: new Date() },
		});

		return {
			ok: true as const,
			cardInstanceId: card.id,
			reward: reward,
			balance: balanceAfter,
			replayed: false,
		};
	});
}
