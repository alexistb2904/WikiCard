import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { getRuntimeGameConfig } from "./config.service.js";
const RECYCLE_ORIGIN = "CardRecycle";
const BULK_RECYCLE_ORIGIN = "CardRecycleBulk";

type Tx = Prisma.TransactionClient;
type RecycleStats = { attack: number; defense: number; power: number };
type RecycleRewardConfig = { minCredits: number; maxCredits: number; statDivisor: number };
type RecycleLinks = {
	auction: { id: string; status: "ACTIVE" | "ENDED" | "CANCELLED" | "SETTLED" } | null;
	deckCard: { id: string; deck: { name: string } } | null;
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

function recycleBlockReason(card: RecycleLinks): string | null {
	if (card.deckCard) {
		return `Cette carte est actuellement utilisée dans le deck « ${card.deckCard.deck.name} ». Retirez-la du deck avant de la recycler.`;
	}
	if (card.auction?.status === "ACTIVE") {
		return "Cette carte est actuellement en vente dans une enchère active. Annulez l’enchère avant de la recycler.";
	}
	if (card.auction?.status === "ENDED") {
		return "Cette carte appartient à une enchère terminée qui n’a pas encore été réglée. Attendez le règlement de l’enchère avant de la recycler.";
	}
	const activeTrade = card.tradeItems.find(
		(item) => item.trade.status === "PENDING_RECIPIENT" || item.trade.status === "PENDING_FINAL_CONFIRMATION"
	);
	if (activeTrade?.trade.status === "PENDING_RECIPIENT") {
		return "Cette carte est engagée dans un échange en attente de réponse du destinataire. Annulez l’échange avant de la recycler.";
	}
	if (activeTrade?.trade.status === "PENDING_FINAL_CONFIRMATION") {
		return "Cette carte est engagée dans un échange en attente de confirmation finale. Terminez ou annulez l’échange avant de la recycler.";
	}
	return null;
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
	if (!card) {
		const blockedCards = await prisma.cardInstance.findMany({
			where: {
				ownerId: input.userId,
				cardDefinitionId: input.cardDefinitionId,
				recycledAt: null,
			},
			orderBy: [{ mintedAt: "desc" }, { id: "desc" }],
			take: 100,
			include: {
				auction: { select: { id: true, status: true } },
				deckCard: { select: { id: true, deck: { select: { name: true } } } },
				tradeItems: { select: { id: true, trade: { select: { status: true } } } },
			},
		});
		const reasons = [...new Set(blockedCards.map((item) => recycleBlockReason(item)).filter((reason): reason is string => Boolean(reason)))];
		if (reasons.length) throw conflict(`Aucun exemplaire recyclable. ${reasons.join(" ")}`);
		throw conflict("Aucun exemplaire disponible de cette carte ne peut être recyclé.");
	}

	return {
		cardInstanceId: card.id,
		cardDefinitionId: input.cardDefinitionId,
		serialNumber: card.serialNumber,
		reward: calculateRecycleReward(card.definition, config.recycleRewards),
		stats: card.definition,
	};
}

async function replayBulkResult(tx: Tx, userId: string, idempotencyKey: string) {
	const existing = await tx.walletTransaction.findUnique({
		where: { idempotencyKey },
		include: { wallet: { select: { userId: true } } },
	});
	if (!existing) return null;
	if (existing.wallet.userId !== userId || existing.originType !== BULK_RECYCLE_ORIGIN) {
		throw conflict("Idempotency key already used");
	}
	const metadata = existing.metadata && typeof existing.metadata === "object" && !Array.isArray(existing.metadata) ? existing.metadata : {};
	const cardInstanceIds = Array.isArray((metadata as Record<string, unknown>).cardInstanceIds)
		? ((metadata as Record<string, unknown>).cardInstanceIds as unknown[]).filter((value): value is string => typeof value === "string")
		: [];
	const skippedDefinitionIds = Array.isArray((metadata as Record<string, unknown>).skippedDefinitionIds)
		? ((metadata as Record<string, unknown>).skippedDefinitionIds as unknown[]).filter((value): value is string => typeof value === "string")
		: [];
	return {
		ok: true as const,
		cardInstanceIds,
		recycledCount: cardInstanceIds.length,
		skippedDefinitionIds,
		reward: existing.amount,
		balance: existing.balanceAfter,
		replayed: true,
	};
}

export async function recycleCardsBulk(input: { userId: string; cardDefinitionIds: string[]; idempotencyKey: string }) {
	const definitionIds = [...new Set(input.cardDefinitionIds)].slice(0, 50);
	if (!definitionIds.length) throw conflict("Aucune carte sélectionnée", 400);
	const config = await getRuntimeGameConfig();

	return prisma.$transaction(async (tx) => {
		const initialReplay = await replayBulkResult(tx, input.userId, input.idempotencyKey);
		if (initialReplay) return initialReplay;

		const eligibleWhere = {
			ownerId: input.userId,
			cardDefinitionId: { in: definitionIds },
			status: "AVAILABLE" as const,
			recycledAt: null,
			deckCard: { is: null },
			OR: [
				{ auction: { is: null } },
				{ auction: { is: { status: { in: ["CANCELLED", "SETTLED"] as const } } } },
			],
			tradeItems: {
				none: { trade: { status: { in: ["PENDING_RECIPIENT", "PENDING_FINAL_CONFIRMATION"] as const } } },
			},
		} satisfies Prisma.CardInstanceWhereInput;

		// Keep the first pass bounded to one candidate per selected definition.
		// serialNumber is globally unique and monotonic, so grouping avoids loading
		// every duplicate a collector may own just to recycle one copy.
		const latestPerDefinition = await tx.cardInstance.groupBy({
			by: ["cardDefinitionId"],
			where: eligibleWhere,
			_max: { serialNumber: true },
		});
		const candidateSerials = latestPerDefinition
			.map((row) => row._max.serialNumber)
			.filter((serial): serial is bigint => serial !== null);
		if (!candidateSerials.length) throw conflict("Aucun exemplaire libre parmi les cartes sélectionnées");

		const candidates = await tx.cardInstance.findMany({
			where: { ...eligibleWhere, serialNumber: { in: candidateSerials } },
			select: { id: true, cardDefinitionId: true },
			orderBy: { id: "asc" },
		});
		for (const card of candidates) {
			await tx.$queryRaw`SELECT id FROM "CardInstance" WHERE id = ${card.id}::uuid FOR UPDATE`;
		}

		const lockedCards = await tx.cardInstance.findMany({
			where: { id: { in: candidates.map((card) => card.id) } },
			include: {
				auction: { select: { id: true, status: true } },
				deckCard: { select: { id: true, deck: { select: { name: true } } } },
				tradeItems: { select: { id: true, trade: { select: { status: true } } } },
				definition: { select: { attack: true, defense: true, power: true } },
			},
		});
		const recyclable = lockedCards.filter(
			(card) => card.ownerId === input.userId && card.status === "AVAILABLE" && !card.recycledAt && !recycleBlockReason(card)
		);
		if (!recyclable.length) {
			const concurrentReplay = await replayBulkResult(tx, input.userId, input.idempotencyKey);
			if (concurrentReplay) return concurrentReplay;
			throw conflict("Les cartes sélectionnées ne sont plus disponibles pour le recyclage");
		}

		const recycledDefinitionIds = new Set(recyclable.map((card) => card.cardDefinitionId));
		const skippedDefinitionIds = definitionIds.filter((id) => !recycledDefinitionIds.has(id));
		const rewards = recyclable.map((card) => calculateRecycleReward(card.definition, config.recycleRewards));
		const reward = rewards.reduce((total, value) => total + value, 0n);
		const cardInstanceIds = recyclable.map((card) => card.id);

		await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${input.userId}::uuid FOR UPDATE`;
		await tx.wallet.upsert({ where: { userId: input.userId }, create: { userId: input.userId }, update: {} });
		await tx.$queryRaw`SELECT id FROM "Wallet" WHERE "userId" = ${input.userId}::uuid FOR UPDATE`;
		const replayAfterWalletLock = await replayBulkResult(tx, input.userId, input.idempotencyKey);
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
				originType: BULK_RECYCLE_ORIGIN,
				originId: input.userId,
				idempotencyKey: input.idempotencyKey,
				metadata: {
					reason: "CARD_RECYCLE_BULK",
					cardInstanceIds,
					cardDefinitionIds: recyclable.map((card) => card.cardDefinitionId),
					skippedDefinitionIds,
					recycleRewards: config.recycleRewards,
				},
			},
		});
		await tx.profileShowcaseSlot.deleteMany({ where: { cardInstanceId: { in: cardInstanceIds } } });
		await tx.cardInstance.updateMany({
			where: { id: { in: cardInstanceIds }, ownerId: input.userId, status: "AVAILABLE", recycledAt: null },
			data: { status: "LOCKED", favorite: false, recycledAt: new Date() },
		});

		return {
			ok: true as const,
			cardInstanceIds,
			recycledCount: cardInstanceIds.length,
			skippedDefinitionIds,
			reward,
			balance: balanceAfter,
			replayed: false,
		};
	});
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
				deckCard: { select: { id: true, deck: { select: { name: true } } } },
				tradeItems: { select: { id: true, trade: { select: { status: true } } } },
				definition: { select: { attack: true, defense: true, power: true } },
			},
		});
		if (!card) throw conflict("Card not found", 404);
		if (card.ownerId !== input.userId) throw conflict("Card does not belong to you", 403);
		if (card.recycledAt) throw conflict("Cette carte a déjà été recyclée.");
		const blockReason = recycleBlockReason(card);
		if (blockReason) throw conflict(blockReason);
		if (card.status !== "AVAILABLE") throw conflict("Cette carte n’est actuellement pas disponible pour le recyclage.");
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
