import type { Prisma, WalletTransactionType } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";

interface WalletMutation {
  userId: string;
  amount: bigint;
  type: WalletTransactionType;
  originType: string;
  originId?: string;
  idempotencyKey: string;
  metadata?: Prisma.InputJsonValue;
}

export async function mutateWallet(input: WalletMutation) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.walletTransaction.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (existing) return existing;

    await tx.$queryRaw`SELECT id FROM "Wallet" WHERE "userId" = ${input.userId}::uuid FOR UPDATE`;
    const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId: input.userId } });
    const after = wallet.balance + input.amount;
    if (after < 0n) throw Object.assign(new Error("Insufficient credits"), { statusCode: 409 });

    await tx.wallet.update({ where: { id: wallet.id }, data: { balance: after, version: { increment: 1 } } });
    return tx.walletTransaction.create({
      data: {
        walletId: wallet.id,
        amount: input.amount,
        balanceBefore: wallet.balance,
        balanceAfter: after,
        type: input.type,
        originType: input.originType,
        originId: input.originId ?? null,
        idempotencyKey: input.idempotencyKey,
        ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
      },
    });
  });
}
