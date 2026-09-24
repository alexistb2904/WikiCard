import { resolve } from "node:path";
import { importWikipediaDump } from "../services/wikipedia-dump-import.service.js";
import { prisma } from "../lib/prisma.js";

function readArg(name: string): string | undefined {
	const prefix = `--${name}=`;
	return process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

const positional = process.argv.slice(2).find((arg) => !arg.startsWith("--"));
if (!positional) {
	console.error("Usage: pnpm --filter @wikicard/api wikipedia:import -- /data/frwiki-latest.wikicard.ndjson.gz [--batch=1000] [--no-cards]");
	process.exit(1);
}

const filePath = resolve(positional);
const batchSize = Number(readArg("batch") ?? "1000");
const createCards = !process.argv.includes("--no-cards");

let lastPrinted = 0;
try {
	const result = await importWikipediaDump(filePath, {
		batchSize,
		createCards,
		onProgress(progress) {
			if (progress.read - lastPrinted < Math.max(batchSize * 10, 10_000)) return;
			lastPrinted = progress.read;
			console.log(
				`[import] read=${progress.read.toLocaleString("fr-FR")} articles=${progress.insertedArticles.toLocaleString("fr-FR")} cards=${progress.createdCards.toLocaleString("fr-FR")} existing=${progress.skippedExisting.toLocaleString("fr-FR")} views=${progress.updatedViews.toLocaleString("fr-FR")}`
			);
		},
	});
	console.log(JSON.stringify(result, null, 2));
} finally {
	await prisma.$disconnect();
}
