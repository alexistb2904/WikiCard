import { prisma } from "../lib/prisma.js";
import { recordGameEvent, recordGameEvents } from "./quest.service.js";

function requirePositiveCredits(value: bigint, label: string) {
	if (value <= 0n) throw Object.assign(new Error(`${label} must be positive`), { statusCode: 400 });
}

export async function createAuction(input: { sellerId: string; cardInstanceId: string; startingPrice: bigint; durationMinutes: number }) {
	requirePositiveCredits(input.startingPrice, "Starting price");
	const duration = Math.max(5, Math.min(10_080, input.durationMinutes));
	const auction = await prisma.$transaction(async (tx) => {
		const card = await tx.cardInstance.findUniqueOrThrow({ where: { id: input.cardInstanceId } });
		if (card.ownerId !== input.sellerId) throw Object.assign(new Error("You do not own this card"), { statusCode: 403 });
		if (card.status !== "AVAILABLE") throw Object.assign(new Error("Card is already locked"), { statusCode: 409 });
		const claimed = await tx.cardInstance.updateMany({
			where: { id: input.cardInstanceId, ownerId: input.sellerId, status: "AVAILABLE" },
			data: { status: "IN_AUCTION" },
		});
		if (claimed.count !== 1) throw Object.assign(new Error("Card is already locked"), { statusCode: 409 });
		const auction = await tx.auction.create({
			data: {
				sellerId: input.sellerId,
				cardInstanceId: input.cardInstanceId,
				startingPrice: input.startingPrice,
				currentPrice: input.startingPrice,
				minimumIncrement: 1n,
				endsAt: new Date(Date.now() + duration * 60_000),
			},
		});
		return auction;
	});
	await recordGameEvent({ userId: input.sellerId, eventType: "LIST_CARD", idempotencyKey: `auction-list:${auction.id}` });
	return auction;
}

export async function createAuctionsBatch(input: { sellerId: string; cardInstanceIds: string[]; startingPrice: bigint; durationMinutes: number }) {
	requirePositiveCredits(input.startingPrice, "Starting price");
	const ids = [...new Set(input.cardInstanceIds)].sort();
	if (!ids.length || ids.length > 20) throw Object.assign(new Error("Select between 1 and 20 cards"), { statusCode: 400 });
	const duration = Math.max(5, Math.min(10_080, input.durationMinutes));
	const auctions = await prisma.$transaction(async (tx) => {
		const cards = await tx.cardInstance.findMany({ where: { id: { in: ids } } });
		if (cards.length !== ids.length) throw Object.assign(new Error("One or more cards no longer exist"), { statusCode: 404 });
		if (cards.some((card) => card.ownerId !== input.sellerId)) throw Object.assign(new Error("One or more cards do not belong to you"), { statusCode: 403 });
		if (cards.some((card) => card.status !== "AVAILABLE")) throw Object.assign(new Error("One or more selected cards are no longer available"), { statusCode: 409 });
		const claimed = await tx.cardInstance.updateMany({
			where: { id: { in: ids }, ownerId: input.sellerId, status: "AVAILABLE" },
			data: { status: "IN_AUCTION" },
		});
		if (claimed.count !== ids.length) throw Object.assign(new Error("One or more selected cards are no longer available"), { statusCode: 409 });
		const endsAt = new Date(Date.now() + duration * 60_000);
		const created = [];
		for (const card of cards) {
			created.push(
				await tx.auction.create({
					data: {
						sellerId: input.sellerId,
						cardInstanceId: card.id,
						startingPrice: input.startingPrice,
						currentPrice: input.startingPrice,
						minimumIncrement: 1n,
						endsAt,
					},
				})
			);
		}
		return created;
	});
	await recordGameEvents(
		auctions.map((auction) => ({
			userId: input.sellerId,
			eventType: "LIST_CARD",
			idempotencyKey: `auction-list:${auction.id}`,
		})),
	);
	return auctions;
}

export async function placeBid(input: {
	auctionId: string;
	bidderId: string;
	amount: bigint;
	idempotencyKey: string;
	antiSnipeWindowSeconds: number;
	antiSnipeExtensionSeconds: number;
}) {
	requirePositiveCredits(input.amount, "Bid");
	return prisma.$transaction(async (tx) => {
		const existing = await tx.auctionBid.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
		if (existing) {
			const current = await tx.auction.findUniqueOrThrow({ where: { id: existing.auctionId }, select: { endsAt: true } });
			return { bid: existing, endsAt: current.endsAt };
		}
		await tx.$queryRaw`SELECT id FROM "Auction" WHERE id = ${input.auctionId}::uuid FOR UPDATE`;
		const auction = await tx.auction.findUniqueOrThrow({
			where: { id: input.auctionId },
			include: { bids: { orderBy: [{ amount: "desc" }, { createdAt: "asc" }], take: 1 } },
		});
		if (auction.status !== "ACTIVE" || auction.endsAt <= new Date()) throw Object.assign(new Error("Auction is no longer active"), { statusCode: 409 });
		if (auction.sellerId === input.bidderId) throw Object.assign(new Error("You cannot bid on your own auction"), { statusCode: 400 });
		const previous = auction.bids[0];
		const minimum = previous ? previous.amount + auction.minimumIncrement : auction.startingPrice;
		if (input.amount < minimum) throw Object.assign(new Error(`Bid must be at least ${minimum}`), { statusCode: 409 });

		const walletUserIds = [
			input.bidderId,
			...(previous && previous.bidderId !== input.bidderId ? [previous.bidderId] : []),
		].sort();
		for (const walletUserId of walletUserIds) {
			await tx.$queryRaw`SELECT id FROM "Wallet" WHERE "userId" = ${walletUserId}::uuid FOR UPDATE`;
		}
		const bidderWallet = await tx.wallet.findUniqueOrThrow({ where: { userId: input.bidderId } });
		const sameBidder = previous?.bidderId === input.bidderId;
		const debit = sameBidder ? input.amount - (previous?.amount ?? 0n) : input.amount;
		if (bidderWallet.balance < debit) throw Object.assign(new Error("Insufficient credits"), { statusCode: 409 });
		const bidderAfter = bidderWallet.balance - debit;
		await tx.wallet.update({ where: { id: bidderWallet.id }, data: { balance: bidderAfter, version: { increment: 1 } } });
		await tx.walletTransaction.create({
			data: {
				walletId: bidderWallet.id,
				amount: -debit,
				balanceBefore: bidderWallet.balance,
				balanceAfter: bidderAfter,
				type: "AUCTION_HOLD",
				originType: "Auction",
				originId: auction.id,
				idempotencyKey: `bid-hold:${input.idempotencyKey}`,
				metadata: { bidAmount: input.amount.toString() },
			},
		});

		if (previous && previous.bidderId !== input.bidderId) {
			const priorWallet = await tx.wallet.findUniqueOrThrow({ where: { userId: previous.bidderId } });
			const priorAfter = priorWallet.balance + previous.amount;
			await tx.wallet.update({ where: { id: priorWallet.id }, data: { balance: priorAfter, version: { increment: 1 } } });
			await tx.walletTransaction.create({
				data: {
					walletId: priorWallet.id,
					amount: previous.amount,
					balanceBefore: priorWallet.balance,
					balanceAfter: priorAfter,
					type: "AUCTION_RELEASE",
					originType: "Auction",
					originId: auction.id,
					idempotencyKey: `outbid-release:${auction.id}:${previous.id}`,
				},
			});
		}

		const remainingMs = auction.endsAt.getTime() - Date.now();
		const shouldExtend = remainingMs <= input.antiSnipeWindowSeconds * 1000;
		const endsAt = shouldExtend ? new Date(auction.endsAt.getTime() + input.antiSnipeExtensionSeconds * 1000) : auction.endsAt;
		const bid = await tx.auctionBid.create({ data: { auctionId: auction.id, bidderId: input.bidderId, amount: input.amount, idempotencyKey: input.idempotencyKey } });
		await tx.auction.update({
			where: { id: auction.id },
			data: {
				currentPrice: input.amount,
				winnerId: input.bidderId,
				version: { increment: 1 },
				...(shouldExtend ? { endsAt, extensionCount: { increment: 1 } } : {}),
			},
		});
		if (previous && previous.bidderId !== input.bidderId) {
			await tx.notification.create({
				data: {
					userId: previous.bidderId,
					type: "AUCTION_OUTBID",
					title: "Vous avez été surenchéri",
					body: "Une autre offre est désormais en tête.",
					metadata: { auctionId: auction.id },
				},
			});
		}
		return { bid, endsAt };
	});
}

export async function settleAuction(auctionId: string) {
	const auction = await prisma.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT id FROM "Auction" WHERE id = ${auctionId}::uuid FOR UPDATE`;
		const auction = await tx.auction.findUniqueOrThrow({ where: { id: auctionId }, include: { cardInstance: true } });
		if (auction.status === "SETTLED") return auction;
		if (auction.status !== "ACTIVE" || auction.endsAt > new Date()) return auction;

		if (!auction.winnerId) {
			await tx.auction.update({ where: { id: auction.id }, data: { status: "SETTLED", settledAt: new Date() } });
			await tx.cardInstance.update({ where: { id: auction.cardInstanceId }, data: { status: "AVAILABLE" } });
			return auction;
		}

		await tx.$queryRaw`SELECT id FROM "Wallet" WHERE "userId" = ${auction.sellerId}::uuid FOR UPDATE`;
		const sellerWallet = await tx.wallet.findUniqueOrThrow({ where: { userId: auction.sellerId } });
		const sellerAfter = sellerWallet.balance + auction.currentPrice;
		await tx.wallet.update({ where: { id: sellerWallet.id }, data: { balance: sellerAfter, version: { increment: 1 } } });
		await tx.walletTransaction.upsert({
			where: { idempotencyKey: `auction-sale:${auction.id}` },
			create: {
				walletId: sellerWallet.id,
				amount: auction.currentPrice,
				balanceBefore: sellerWallet.balance,
				balanceAfter: sellerAfter,
				type: "AUCTION_SALE",
				originType: "Auction",
				originId: auction.id,
				idempotencyKey: `auction-sale:${auction.id}`,
			},
			update: {},
		});
		await tx.cardInstance.update({ where: { id: auction.cardInstanceId }, data: { ownerId: auction.winnerId, status: "AVAILABLE" } });
		await tx.auction.update({ where: { id: auction.id }, data: { status: "SETTLED", settledAt: new Date() } });
		await tx.notification.createMany({
			data: [
				{
					userId: auction.sellerId,
					type: "CARD_SOLD",
					title: "Carte vendue",
					body: `Votre carte a été vendue pour ${auction.currentPrice.toString()} Credits.`,
					metadata: { auctionId: auction.id },
				},
				{
					userId: auction.winnerId,
					type: "AUCTION_WON",
					title: "Enchère remportée",
					body: "La carte est maintenant dans votre collection.",
					metadata: { auctionId: auction.id },
				},
			],
		});
		return auction;
	});
	if (auction.status === "SETTLED" && auction.winnerId) {
		await recordGameEvents([
			{ userId: auction.sellerId, eventType: "SELL_CARD", idempotencyKey: `auction-sale:${auction.id}` },
			{ userId: auction.winnerId, eventType: "BUY_CARD", idempotencyKey: `auction-buy:${auction.id}` },
		]);
	}
	return auction;
}

export async function cancelAuction(auctionId: string) {
	return prisma.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT id FROM "Auction" WHERE id = ${auctionId}::uuid FOR UPDATE`;
		const auction = await tx.auction.findUniqueOrThrow({ where: { id: auctionId } });
		if (auction.status !== "ACTIVE") throw Object.assign(new Error("Only active auctions can be cancelled"), { statusCode: 409 });
		if (auction.winnerId) {
			await tx.$queryRaw`SELECT id FROM "Wallet" WHERE "userId" = ${auction.winnerId}::uuid FOR UPDATE`;
			const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId: auction.winnerId } });
			const after = wallet.balance + auction.currentPrice;
			await tx.wallet.update({ where: { id: wallet.id }, data: { balance: after, version: { increment: 1 } } });
			await tx.walletTransaction.create({
				data: {
					walletId: wallet.id,
					amount: auction.currentPrice,
					balanceBefore: wallet.balance,
					balanceAfter: after,
					type: "AUCTION_RELEASE",
					originType: "Auction",
					originId: auction.id,
					idempotencyKey: `admin-cancel-release:${auction.id}`,
				},
			});
			await tx.notification.create({
				data: { userId: auction.winnerId, type: "AUCTION_CANCELLED", title: "Enchère annulée", body: "Votre offre a été remboursée.", metadata: { auctionId: auction.id } },
			});
		}
		await tx.cardInstance.update({ where: { id: auction.cardInstanceId }, data: { status: "AVAILABLE" } });
		await tx.auction.update({ where: { id: auction.id }, data: { status: "CANCELLED", settledAt: new Date() } });
		await tx.notification.create({
			data: {
				userId: auction.sellerId,
				type: "AUCTION_CANCELLED",
				title: "Enchère annulée",
				body: "Votre carte est à nouveau disponible.",
				metadata: { auctionId: auction.id },
			},
		});
		return { ok: true };
	});
}
