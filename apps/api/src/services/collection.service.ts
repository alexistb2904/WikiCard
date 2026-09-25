import { prisma } from "../lib/prisma.js";

export async function getCollectionCounts(userId: string) {
	const rows = await prisma.$queryRaw<Array<{ copies: bigint; discovered: bigint }>>`
		SELECT COUNT(*) AS copies, COUNT(DISTINCT "cardDefinitionId") AS discovered
		FROM "CardInstance"
		WHERE "ownerId" = ${userId}::uuid
	`;
	const row = rows[0];
	return {
		copies: Number(row?.copies ?? 0n),
		discovered: Number(row?.discovered ?? 0n),
	};
}
