import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { getRuntimeGameConfig } from "./config.service.js";

const ORIGIN = "CardServerSale";
const BULK_ORIGIN = "CardServerSaleBulk";
const DEFAULT_DISCOUNT_PERCENT = 95;
type Tx = Prisma.TransactionClient;

function conflict(message: string, statusCode = 409) {
	return Object.assign(new Error(message), { statusCode });
}

export function serverSalePayout(marketValue: bigint, discountPercent = DEFAULT_DISCOUNT_PERCENT): bigint {
	const normalizedDiscount = Math.min(99, Math.max(0, Math.trunc(discountPercent)));
	const payoutPercent = BigInt(100 - normalizedDiscount);
	return marketValue > 0n ? (marketValue * payoutPercent) / 100n || 1n : 1n;
}

async function saleEnabled(db: Tx): Promise<boolean> {
	const row = await db.gameConfig.findUnique({ where: { key: "serverCardSaleEnabled" }, select: { value: true } });
	return typeof row?.value === "boolean" ? row.value : true;
}

async function saleDiscountPercent(db: Tx): Promise<number> {
	const row = await db.gameConfig.findUnique({ where: { key: "serverCardSaleDiscountPercent" }, select: { value: true } });
	const value = row?.value;
	return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 99 ? value : DEFAULT_DISCOUNT_PERCENT;
}

export async function getServerSaleState() {
	const config = await getRuntimeGameConfig();
	const discountPercent = config.serverCardSaleDiscountPercent;
	return { enabled: config.serverCardSaleEnabled, payoutPercent: 100 - discountPercent, discountPercent };
}

async function replayResult(tx: Tx, userId: string, cardInstanceId: string, idempotencyKey: string) {
	const existing = await tx.walletTransaction.findUnique({
		where: { idempotencyKey },
		include: { wallet: { select: { userId: true } } },
	});
	if (!existing) return null;
	if (existing.wallet.userId !== userId || existing.originType !== ORIGIN || existing.originId !== cardInstanceId) {
		throw conflict("Cette clé de transaction a déjà été utilisée.");
	}
	return { ok: true as const, cardInstanceId, payout: existing.amount, balance: existing.balanceAfter, replayed: true };
}

async function replayBulkResult(tx: Tx, userId: string, idempotencyKey: string) {
	const existing = await tx.walletTransaction.findUnique({
		where: { idempotencyKey },
		include: { wallet: { select: { userId: true } } },
	});
	if (!existing) return null;
	if (existing.wallet.userId !== userId || existing.originType !== BULK_ORIGIN || existing.originId !== userId) {
		throw conflict("Cette clé de transaction a déjà été utilisée.");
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
		soldCount: cardInstanceIds.length,
		skippedDefinitionIds,
		payout: existing.amount,
		balance: existing.balanceAfter,
		replayed: true,
	};
}

const availableCardWhere = (userId: string, cardDefinitionId: string) =>
	({
		ownerId: userId,
		cardDefinitionId,
		status: "AVAILABLE" as const,
		recycledAt: null,
		deckCard: { is: null },
		OR: [{ auction: { is: null } }, { auction: { is: { status: { in: ["CANCELLED", "SETTLED"] as const } } } }],
		tradeItems: { none: { trade: { status: { in: ["PENDING_RECIPIENT", "PENDING_FINAL_CONFIRMATION"] as const } } } },
	}) satisfies Prisma.CardInstanceWhereInput;

export async function getServerSalePreview(input: { userId: string; cardDefinitionId: string }) {
	const config = await getRuntimeGameConfig();
	if (!config.serverCardSaleEnabled) throw conflict("La vente au serveur est désactivée par l’administration.");
	const discountPercent = config.serverCardSaleDiscountPercent;
	const card = await prisma.cardInstance.findFirst({
		where: availableCardWhere(input.userId, input.cardDefinitionId),
		orderBy: [{ mintedAt: "desc" }, { id: "desc" }],
		select: {
			id: true,
			serialNumber: true,
			definition: { select: { marketValue: true } },
		},
	});
	if (!card) throw conflict("Aucun exemplaire libre de cette carte. Vérifiez vos decks, enchères et échanges.");
	return {
		cardInstanceId: card.id,
		cardDefinitionId: input.cardDefinitionId,
		serialNumber: card.serialNumber,
		marketValue: card.definition.marketValue,
		payout: serverSalePayout(card.definition.marketValue, discountPercent),
		payoutPercent: 100 - discountPercent,
	};
}

export async function sellCardsToServerBulk(input: { userId: string; cardDefinitionIds: string[]; idempotencyKey: string }) {
	const definitionIds = [...new Set(input.cardDefinitionIds)].slice(0, 50);
	if (!definitionIds.length) throw conflict("Aucune carte sélectionnée.", 400);

	return prisma.$transaction(async (tx) => {
		const initialReplay = await replayBulkResult(tx, input.userId, input.idempotencyKey);
		if (initialReplay) return initialReplay;
		if (!(await saleEnabled(tx))) throw conflict("La vente au serveur est désactivée par l’administration.");
		const discountPercent = await saleDiscountPercent(tx);

		const eligibleWhere = {
			ownerId: input.userId,
			cardDefinitionId: { in: definitionIds },
			status: "AVAILABLE" as const,
			recycledAt: null,
			deckCard: { is: null },
			OR: [{ auction: { is: null } }, { auction: { is: { status: { in: ["CANCELLED", "SETTLED"] as const } } } }],
			tradeItems: { none: { trade: { status: { in: ["PENDING_RECIPIENT", "PENDING_FINAL_CONFIRMATION"] as const } } } },
		} satisfies Prisma.CardInstanceWhereInput;

		const latestPerDefinition = await tx.cardInstance.groupBy({
			by: ["cardDefinitionId"],
			where: eligibleWhere,
			_max: { serialNumber: true },
		});
		const candidateSerials = latestPerDefinition
			.map((row) => row._max.serialNumber)
			.filter((serial): serial is bigint => serial !== null);
		if (!candidateSerials.length) throw conflict("Aucun exemplaire libre parmi les cartes sélectionnées.");

		const candidates = await tx.cardInstance.findMany({
			where: { ...eligibleWhere, serialNumber: { in: candidateSerials } },
			select: { id: true, cardDefinitionId: true },
			orderBy: { id: "asc" },
		});
		await tx.$queryRaw(
			Prisma.sql`SELECT id FROM "CardInstance" WHERE id IN (${Prisma.join(candidates.map((card) => Prisma.sql`${card.id}::uuid`))}) FOR UPDATE`
		);

		const lockedCards = await tx.cardInstance.findMany({
			where: { id: { in: candidates.map((card) => card.id) } },
			include: {
				auction: { select: { status: true } },
				deckCard: { select: { id: true } },
				tradeItems: { select: { trade: { select: { status: true } } } },
				definition: { select: { marketValue: true } },
			},
		});
		const sellable = lockedCards.filter(
			(card) =>
				card.ownerId === input.userId &&
				card.status === "AVAILABLE" &&
				!card.recycledAt &&
				!card.deckCard &&
				card.auction?.status !== "ACTIVE" &&
				card.auction?.status !== "ENDED" &&
				!card.tradeItems.some((item) => item.trade.status === "PENDING_RECIPIENT" || item.trade.status === "PENDING_FINAL_CONFIRMATION")
		);
		if (!sellable.length) {
			const concurrentReplay = await replayBulkResult(tx, input.userId, input.idempotencyKey);
			if (concurrentReplay) return concurrentReplay;
			throw conflict("Les cartes sélectionnées ne sont plus disponibles à la vente.");
		}

		const soldDefinitionIds = new Set(sellable.map((card) => card.cardDefinitionId));
		const skippedDefinitionIds = definitionIds.filter((id) => !soldDefinitionIds.has(id));
		const cardInstanceIds = sellable.map((card) => card.id);
		const payout = sellable.reduce((total, card) => total + serverSalePayout(card.definition.marketValue, discountPercent), 0n);

		await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${input.userId}::uuid FOR UPDATE`;
		await tx.wallet.upsert({ where: { userId: input.userId }, create: { userId: input.userId }, update: {} });
		await tx.$queryRaw`SELECT id FROM "Wallet" WHERE "userId" = ${input.userId}::uuid FOR UPDATE`;
		const replayAfterWalletLock = await replayBulkResult(tx, input.userId, input.idempotencyKey);
		if (replayAfterWalletLock) return replayAfterWalletLock;

		const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId: input.userId } });
		const balanceAfter = wallet.balance + payout;
		await tx.wallet.update({ where: { id: wallet.id }, data: { balance: balanceAfter, version: { increment: 1 } } });
		await tx.walletTransaction.create({
			data: {
				walletId: wallet.id,
				amount: payout,
				balanceBefore: wallet.balance,
				balanceAfter,
				type: "SYSTEM_REWARD",
				originType: BULK_ORIGIN,
				originId: input.userId,
				idempotencyKey: input.idempotencyKey,
				metadata: {
					reason: "CARD_SERVER_SALE_BULK",
					cardInstanceIds,
					cardDefinitionIds: sellable.map((card) => card.cardDefinitionId),
					skippedDefinitionIds,
					discountPercent,
					items: sellable.map((card) => ({
						cardInstanceId: card.id,
						cardDefinitionId: card.cardDefinitionId,
						serialNumber: card.serialNumber.toString(),
						marketValue: card.definition.marketValue.toString(),
						payout: serverSalePayout(card.definition.marketValue, discountPercent).toString(),
					})),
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
			soldCount: cardInstanceIds.length,
			skippedDefinitionIds,
			payout,
			balance: balanceAfter,
			replayed: false,
		};
	});
}

export async function sellCardToServer(input: { userId: string; cardInstanceId: string; expectedPayout: bigint; expectedMarketValue: bigint; idempotencyKey: string }) {
	return prisma.$transaction(async (tx) => {
		const initialReplay = await replayResult(tx, input.userId, input.cardInstanceId, input.idempotencyKey);
		if (initialReplay) return initialReplay;

		const locked = await tx.$queryRaw<Array<{ id: string }>>`
			SELECT id FROM "CardInstance" WHERE id = ${input.cardInstanceId}::uuid FOR UPDATE
		`;
		if (!locked.length) throw conflict("Carte introuvable.", 404);
		const replayAfterCardLock = await replayResult(tx, input.userId, input.cardInstanceId, input.idempotencyKey);
		if (replayAfterCardLock) return replayAfterCardLock;

		const card = await tx.cardInstance.findUnique({
			where: { id: input.cardInstanceId },
			include: {
				auction: { select: { status: true } },
				deckCard: { select: { id: true } },
				tradeItems: { select: { trade: { select: { status: true } } } },
				definition: { select: { marketValue: true } },
			},
		});
		if (!card) throw conflict("Carte introuvable.", 404);
		if (card.ownerId !== input.userId) throw conflict("Cette carte ne vous appartient pas.", 403);
		if (card.recycledAt || card.status !== "AVAILABLE") throw conflict("Cette carte n’est plus disponible à la vente.");
		if (
			card.deckCard ||
			card.auction?.status === "ACTIVE" ||
			card.auction?.status === "ENDED" ||
			card.tradeItems.some((item) => item.trade.status === "PENDING_RECIPIENT" || item.trade.status === "PENDING_FINAL_CONFIRMATION")
		) {
			throw conflict("Cette carte est utilisée dans un deck, une enchère ou un échange.");
		}
		if (!(await saleEnabled(tx))) throw conflict("La vente au serveur est désactivée par l’administration.");
		const discountPercent = await saleDiscountPercent(tx);
		const payout = serverSalePayout(card.definition.marketValue, discountPercent);
		if (card.definition.marketValue !== input.expectedMarketValue || payout !== input.expectedPayout) {
			throw conflict("La cote a changé. Consultez le nouveau prix avant de vendre.");
		}

		await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${input.userId}::uuid FOR UPDATE`;
		await tx.wallet.upsert({ where: { userId: input.userId }, create: { userId: input.userId }, update: {} });
		await tx.$queryRaw`SELECT id FROM "Wallet" WHERE "userId" = ${input.userId}::uuid FOR UPDATE`;
		const replayAfterWalletLock = await replayResult(tx, input.userId, input.cardInstanceId, input.idempotencyKey);
		if (replayAfterWalletLock) return replayAfterWalletLock;
		const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId: input.userId } });
		const balanceAfter = wallet.balance + payout;
		await tx.wallet.update({ where: { id: wallet.id }, data: { balance: balanceAfter, version: { increment: 1 } } });
		await tx.walletTransaction.create({
			data: {
				walletId: wallet.id,
				amount: payout,
				balanceBefore: wallet.balance,
				balanceAfter,
				type: "SYSTEM_REWARD",
				originType: ORIGIN,
				originId: card.id,
				idempotencyKey: input.idempotencyKey,
				metadata: {
					reason: "CARD_SERVER_SALE",
					cardDefinitionId: card.cardDefinitionId,
					serialNumber: card.serialNumber.toString(),
					marketValue: card.definition.marketValue.toString(),
					discountPercent,
				},
			},
		});
		await tx.profileShowcaseSlot.deleteMany({ where: { cardInstanceId: card.id } });
		await tx.cardInstance.update({
			where: { id: card.id },
			data: { status: "LOCKED", favorite: false, recycledAt: new Date() },
		});
		return { ok: true as const, cardInstanceId: card.id, payout, balance: balanceAfter, replayed: false };
	});
}
