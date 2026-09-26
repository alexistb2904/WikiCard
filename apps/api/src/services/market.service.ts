import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { emitToMarket } from "../lib/realtime.js";
import { recordGameEvent } from "./quest.service.js";
import { recordGuildActivity } from "./guild-competition.service.js";
import { createNotification } from "./notification.service.js";

function requirePositiveCredits(value: bigint, label: string) {
	if (value <= 0n) throw Object.assign(new Error(`${label} must be positive`), { statusCode: 400 });
}

export async function createAuction(input: { sellerId: string; cardInstanceId: string; startingPrice: bigint; durationMinutes: number }) {
	requirePositiveCredits(input.startingPrice, "Starting price");
	const duration = Math.max(5, Math.min(10_080, input.durationMinutes));
	const auction = await prisma.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT id FROM "CardInstance" WHERE id = ${input.cardInstanceId}::uuid FOR UPDATE`;
		const card = await tx.cardInstance.findUniqueOrThrow({ where: { id: input.cardInstanceId } });
		if (card.ownerId !== input.sellerId) throw Object.assign(new Error("You do not own this card"), { statusCode: 403 });
		if (card.status !== "AVAILABLE") throw Object.assign(new Error("Card is already locked"), { statusCode: 409 });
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
		await tx.cardInstance.update({ where: { id: card.id }, data: { status: "IN_AUCTION" } });
		return auction;
	});
	await recordGameEvent({ userId: input.sellerId, eventType: "LIST_CARD", idempotencyKey: `auction-list:${auction.id}` });
	emitToMarket("market:update", { kind: "listed", auctionIds: [auction.id] });
	return auction;
}

export async function createAuctionsBatch(input: { sellerId: string; cardInstanceIds: string[]; startingPrice: bigint; durationMinutes: number }) {
	requirePositiveCredits(input.startingPrice, "Starting price");
	const ids = [...new Set(input.cardInstanceIds)].sort();
	if (!ids.length || ids.length > 20) throw Object.assign(new Error("Select between 1 and 20 cards"), { statusCode: 400 });
	const duration = Math.max(5, Math.min(10_080, input.durationMinutes));
	const auctions = await prisma.$transaction(async (tx) => {
		for (const id of ids) await tx.$queryRaw`SELECT id FROM "CardInstance" WHERE id = ${id}::uuid FOR UPDATE`;
		const cards = await tx.cardInstance.findMany({ where: { id: { in: ids } } });
		if (cards.length !== ids.length) throw Object.assign(new Error("One or more cards no longer exist"), { statusCode: 404 });
		if (cards.some((card) => card.ownerId !== input.sellerId)) throw Object.assign(new Error("One or more cards do not belong to you"), { statusCode: 403 });
		if (cards.some((card) => card.status !== "AVAILABLE")) throw Object.assign(new Error("One or more selected cards are no longer available"), { statusCode: 409 });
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
		await tx.cardInstance.updateMany({ where: { id: { in: ids } }, data: { status: "IN_AUCTION" } });
		return created;
	});
	await Promise.all(auctions.map((auction) => recordGameEvent({ userId: input.sellerId, eventType: "LIST_CARD", idempotencyKey: `auction-list:${auction.id}` })));
	emitToMarket("market:update", { kind: "listed", auctionIds: auctions.map((auction) => auction.id) });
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
	let outbidUserId: string | null = null;
	let outbidAuctionId = "";
	let realtimeBid:
		| {
				auctionId: string;
				currentPrice: string;
				endsAt: string;
				bid: {
					id: string;
					amount: string;
					createdAt: string;
					bidder: { id: string; username: string; avatarUrl: string | null };
				};
		  }
		| null = null;
	const bidResult = await prisma.$transaction(async (tx) => {
		const existing = await tx.auctionBid.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
		if (existing) return existing;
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

		const bidderRows = await tx.$queryRaw<Array<{ id: string; username: string; avatarUrl: string | null; publicAvatarVisible: boolean }>>`
			SELECT id, username, "avatarUrl", "publicAvatarVisible" FROM "User" WHERE id = ${input.bidderId}::uuid FOR UPDATE
		`;
		const bidder = bidderRows[0];
		if (!bidder) throw Object.assign(new Error("Bidder not found"), { statusCode: 404 });
		await tx.wallet.upsert({ where: { userId: input.bidderId }, create: { userId: input.bidderId }, update: {} });
		await tx.$queryRaw`SELECT id FROM "Wallet" WHERE "userId" = ${input.bidderId}::uuid FOR UPDATE`;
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
			await tx.$queryRaw`SELECT id FROM "Wallet" WHERE "userId" = ${previous.bidderId}::uuid FOR UPDATE`;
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
		const bid = await tx.auctionBid.create({ data: { auctionId: auction.id, bidderId: input.bidderId, amount: input.amount, idempotencyKey: input.idempotencyKey } });
		const updatedAuction = await tx.auction.update({
			where: { id: auction.id },
			data: {
				currentPrice: input.amount,
				winnerId: input.bidderId,
				version: { increment: 1 },
				...(shouldExtend ? { endsAt: new Date(auction.endsAt.getTime() + input.antiSnipeExtensionSeconds * 1000), extensionCount: { increment: 1 } } : {}),
			},
			select: { id: true, currentPrice: true, endsAt: true },
		});
		realtimeBid = {
			auctionId: updatedAuction.id,
			currentPrice: updatedAuction.currentPrice.toString(),
			endsAt: updatedAuction.endsAt.toISOString(),
			bid: {
				id: bid.id,
				amount: bid.amount.toString(),
				createdAt: bid.createdAt.toISOString(),
				bidder: {
					id: bidder.id,
					username: bidder.username,
					avatarUrl: bidder.publicAvatarVisible ? bidder.avatarUrl : null,
				},
			},
		};
		if (previous && previous.bidderId !== input.bidderId) {
			outbidUserId = previous.bidderId;
			outbidAuctionId = auction.id;
		}
		return bid;
	});
	const emittedBid = realtimeBid as
		| {
				auctionId: string;
				currentPrice: string;
				endsAt: string;
				bid: { id: string; amount: string; createdAt: string; bidder: { id: string; username: string; avatarUrl: string | null } };
		  }
		| null;
	if (emittedBid) {
		emitToMarket("market:update", {
			kind: "bid",
			auctionId: emittedBid.auctionId,
			currentPrice: emittedBid.currentPrice,
			endsAt: emittedBid.endsAt,
			bid: emittedBid.bid,
		});
	}
	if (outbidUserId) {
		void createNotification({
			userId: outbidUserId,
			type: "AUCTION_OUTBID",
			title: "Vous avez été surenchéri",
			body: "Une autre offre est désormais en tête.",
			metadata: { auctionId: outbidAuctionId },
		}).catch(() => undefined);
	}
	return bidResult;
}

export async function settleAuction(auctionId: string) {
	const pushes: Array<{ userId: string; type: string; title: string; body: string; metadata: Prisma.InputJsonValue }> = [];
	let didSettle = false;
	const auction = await prisma.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT id FROM "Auction" WHERE id = ${auctionId}::uuid FOR UPDATE`;
		const auction = await tx.auction.findUniqueOrThrow({ where: { id: auctionId }, include: { cardInstance: true } });
		if (auction.status === "SETTLED") return auction;
		if (auction.status !== "ACTIVE" || auction.endsAt > new Date()) return auction;

		if (!auction.winnerId) {
			const settled = await tx.auction.update({ where: { id: auction.id }, data: { status: "SETTLED", settledAt: new Date() } });
			await tx.cardInstance.update({ where: { id: auction.cardInstanceId }, data: { status: "AVAILABLE" } });
			didSettle = true;
			return { ...auction, ...settled };
		}

		await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${auction.sellerId}::uuid FOR UPDATE`;
		await tx.wallet.upsert({ where: { userId: auction.sellerId }, create: { userId: auction.sellerId }, update: {} });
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
		const settled = await tx.auction.update({ where: { id: auction.id }, data: { status: "SETTLED", settledAt: new Date() } });
		didSettle = true;
		pushes.push(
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
			}
		);
		return { ...auction, ...settled };
	});
	if (didSettle && auction.status === "SETTLED" && auction.winnerId) {
		await Promise.all([
			recordGameEvent({ userId: auction.sellerId, eventType: "SELL_CARD", idempotencyKey: `auction-sale:${auction.id}` }),
			recordGuildActivity({ userId: auction.sellerId, type: "SELL_CARD", idempotencyKey: `guild-auction-sale:${auction.id}` }),
			recordGameEvent({ userId: auction.winnerId, eventType: "BUY_CARD", idempotencyKey: `auction-buy:${auction.id}` }),
		]);
	}
	for (const push of pushes) void createNotification(push).catch(() => undefined);
	if (didSettle) emitToMarket("market:update", { kind: "removed", auctionId: auction.id });
	return auction;
}

export async function cancelAuction(auctionId: string) {
	const pushes: Array<{ userId: string; type: string; title: string; body: string; metadata: Prisma.InputJsonValue }> = [];
	const result = await prisma.$transaction(async (tx) => {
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
			pushes.push({
				userId: auction.winnerId,
				type: "AUCTION_CANCELLED",
				title: "Enchère annulée",
				body: "Votre offre a été remboursée.",
				metadata: { auctionId: auction.id },
			});
		}
		await tx.cardInstance.update({ where: { id: auction.cardInstanceId }, data: { status: "AVAILABLE" } });
		await tx.auction.update({ where: { id: auction.id }, data: { status: "CANCELLED", settledAt: new Date() } });
		pushes.push({
			userId: auction.sellerId,
			type: "AUCTION_CANCELLED",
			title: "Enchère annulée",
			body: "Votre carte est à nouveau disponible.",
			metadata: { auctionId: auction.id },
		});
		return { ok: true };
	});
	for (const push of pushes) void createNotification(push).catch(() => undefined);
	emitToMarket("market:update", { kind: "removed", auctionId });
	return result;
}
