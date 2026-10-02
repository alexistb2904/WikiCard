import { RARITY_ENGINE_VERSION } from "@wikicard/shared";
import { prisma } from "../lib/prisma.js";
import { regradeStoredCardsBulkBatch } from "../services/rarity-regrade.service.js";

function numericOption(name: string, fallback: number): number {
	const raw = process.argv.find((arg) => arg.startsWith(`--${name}=`))?.split("=")[1];
	const value = raw === undefined ? fallback : Number(raw);
	if (!Number.isInteger(value) || value < 1) throw new Error(`--${name} must be a positive integer`);
	return value;
}

const batchSize = Math.min(5_000, numericOption("batch", 2_000));
const limit = numericOption("limit", Number.MAX_SAFE_INTEGER);
let cursor: string | undefined;
let inspected = 0;
let updated = 0;

try {
	while (inspected < limit) {
		const batch = await prisma.cardDefinition.findMany({
			where: {
				rarityVersion: { not: RARITY_ENGINE_VERSION },
				...(cursor ? { id: { gt: cursor } } : {}),
			},
			orderBy: { id: "asc" },
			take: Math.min(batchSize, limit - inspected),
			select: { id: true },
		});
		if (!batch.length) break;
		updated += await regradeStoredCardsBulkBatch(batch.map((card) => card.id));
		inspected += batch.length;
		cursor = batch.at(-1)!.id;
		if (inspected % 20_000 < batchSize || batch.length < batchSize) {
			console.log(`[regrade] inspected=${inspected.toLocaleString("fr-FR")} updated=${updated.toLocaleString("fr-FR")}`);
		}
	}
	console.log(JSON.stringify({ inspected, updated, version: RARITY_ENGINE_VERSION }));
} finally {
	await prisma.$disconnect();
}
