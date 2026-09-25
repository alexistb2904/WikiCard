import { createReadStream } from "node:fs";
import { createGunzip } from "node:zlib";
import { createInterface } from "node:readline";
import { calculateCardStats, calculateRarity, CARD_STATS_ENGINE_VERSION, RARITY_ENGINE_VERSION, type ArticleSignals } from "@wikicard/shared";
import type { Prisma } from "../../generated/prisma/client.js";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { invalidateLibraryCache } from "./catalog-cache.service.js";

const headerSchema = z.object({
	kind: z.literal("wikicard-frwiki-export"),
	schemaVersion: z.literal(1),
	language: z.literal("fr"),
	generatedAt: z.string(),
});

const articleSchema = z.object({
	kind: z.literal("article"),
	pageId: z.number().int().positive(),
	title: z.string().min(1).max(600),
	normalizedTitle: z.string().min(1).max(600).optional(),
	description: z.string().min(1).max(500),
	extract: z.string().min(1).max(2000),
	url: z.string().url(),
	imageUrl: z.string().url().nullable(),
	wikidataId: z.string().max(32).nullable(),
	articleType: z.string().min(1).max(64).nullable().optional(),
	articleLength: z.number().int().nonnegative(),
	categories: z.array(z.string().max(500)).max(1000),
	tags: z.array(z.string().max(500)).max(32),
	referenceCount: z.number().int().nonnegative(),
	avgDailyViews90d: z.number().nonnegative().optional().default(0),
	avgDailyViews365d: z.number().nonnegative().optional().default(0),
	viewsStdDev90d: z.number().nonnegative().optional().default(0),
	franceRelevance: z.number().min(0).max(1),
	culturalSignal: z.number().min(0).max(1),
	historicalSignal: z.number().min(0).max(1),
	internetSignal: z.number().min(0).max(1),
	uniquenessSignal: z.number().min(0).max(1),
	qualitySignal: z.number().min(0).max(1),
	rawMetadata: z.record(z.string(), z.unknown()),
});

type DumpArticle = z.infer<typeof articleSchema>;

export interface WikipediaDumpImportProgress {
	read: number;
	insertedArticles: number;
	createdCards: number;
	skippedExisting: number;
	updatedViews: number;
}

export interface WikipediaDumpImportResult extends WikipediaDumpImportProgress {
	schemaVersion: number;
	generatedAt: string;
}

interface ImportOptions {
	batchSize?: number;
	createCards?: boolean;
	onProgress?: (progress: WikipediaDumpImportProgress) => void | Promise<void>;
}

function signalsFor(record: DumpArticle): ArticleSignals {
	return {
		avgDailyViews90d: record.avgDailyViews90d,
		avgDailyViews365d: record.avgDailyViews365d,
		viewsStdDev90d: record.viewsStdDev90d,
		articleLength: record.articleLength,
		languageCount: 0,
		incomingLinks: 0,
		referenceCount: record.referenceCount,
		categoryCount: record.categories.length,
		ageDays: 0,
		wikidataSitelinks: 0,
		franceRelevance: record.franceRelevance,
		culturalSignal: record.culturalSignal,
		historicalSignal: record.historicalSignal,
		internetSignal: record.internetSignal,
		uniquenessSignal: record.uniquenessSignal,
		qualitySignal: record.qualitySignal,
	};
}

function articleCreateData(record: DumpArticle): Prisma.WikipediaArticleCreateManyInput {
	return {
		pageId: BigInt(record.pageId),
		title: record.title,
		normalizedTitle: record.title.toLocaleLowerCase("fr-FR"),
		description: record.description,
		extract: record.extract,
		url: record.url,
		imageUrl: record.imageUrl,
		wikidataId: record.wikidataId,
		articleType: record.articleType ?? null,
		articleLength: record.articleLength,
		categories: record.categories as unknown as Prisma.InputJsonValue,
		tags: record.tags.slice(0, 12),
		referenceCount: record.referenceCount,
		avgDailyViews90d: record.avgDailyViews90d,
		avgDailyViews365d: record.avgDailyViews365d,
		viewsStdDev90d: record.viewsStdDev90d,
		franceRelevance: record.franceRelevance,
		culturalSignal: record.culturalSignal,
		historicalSignal: record.historicalSignal,
		internetSignal: record.internetSignal,
		uniquenessSignal: record.uniquenessSignal,
		qualitySignal: record.qualitySignal,
		rawMetadata: record.rawMetadata as Prisma.InputJsonValue,
	};
}

async function flushBatch(
	records: DumpArticle[],
	createCards: boolean
): Promise<{ insertedArticles: number; createdCards: number; skippedExisting: number; updatedViews: number }> {
	if (!records.length) return { insertedArticles: 0, createdCards: 0, skippedExisting: 0, updatedViews: 0 };

	const inserted = await prisma.wikipediaArticle.createMany({
		data: records.map(articleCreateData),
		skipDuplicates: true,
	});

	// A second import can supply pageviews that were absent from the first export.
	// Keep measurements from live hydration and never replace known views with zeros.
	const viewRows = records
		.filter((record) => record.avgDailyViews90d > 0 || record.avgDailyViews365d > 0)
		.map((record) => ({
			page_id: String(record.pageId),
			daily90: record.avgDailyViews90d,
			daily365: record.avgDailyViews365d,
			stddev90: record.viewsStdDev90d,
		}));
	let updatedViews = 0;
	if (viewRows.length) {
		const counts = await prisma.$queryRaw<Array<{ updated: number }>>`
      WITH changed AS (
        UPDATE "WikipediaArticle" AS article
        SET "avgDailyViews90d" = views.daily90,
            "avgDailyViews365d" = views.daily365,
            "viewsStdDev90d" = views.stddev90
        FROM jsonb_to_recordset(${JSON.stringify(viewRows)}::jsonb)
          AS views(page_id bigint, daily90 double precision, daily365 double precision, stddev90 double precision)
        WHERE article."pageId" = views.page_id
          AND article."hydratedAt" IS NULL
          AND (article."avgDailyViews90d", article."avgDailyViews365d", article."viewsStdDev90d")
            IS DISTINCT FROM (views.daily90, views.daily365, views.stddev90)
        RETURNING article.id
      ), invalidated AS (
        UPDATE "CardDefinition" AS card
        SET "rarityVersion" = ${`${RARITY_ENGINE_VERSION}:views-stale`}
        FROM changed
        WHERE card."wikipediaArticleId" = changed.id
        RETURNING card.id
      )
      SELECT (SELECT COUNT(*)::integer FROM changed) AS updated,
             (SELECT COUNT(*)::integer FROM invalidated) AS invalidated
    `;
		updatedViews = counts[0]?.updated ?? 0;
	}

	if (!createCards) {
		return {
			insertedArticles: inserted.count,
			createdCards: 0,
			skippedExisting: records.length - inserted.count,
			updatedViews,
		};
	}

	const pageIds = records.map((record) => BigInt(record.pageId));
	const articleRows = await prisma.wikipediaArticle.findMany({
		where: { pageId: { in: pageIds } },
		select: { id: true, pageId: true },
	});
	const source = new Map(records.map((record) => [String(record.pageId), record]));

	const cards: Prisma.CardDefinitionCreateManyInput[] = [];
	for (const article of articleRows) {
		const record = source.get(article.pageId.toString());
		if (!record) continue;
		const signals = signalsFor(record);
		const rarity = calculateRarity(signals);
		const stats = calculateCardStats(signals, rarity.rarity);
		const baseValue = BigInt(Math.max(25, Math.round(50 + rarity.rarityScore * 12_000 + stats.power * 0.65)));
		cards.push({
			wikipediaArticleId: article.id,
			rarity: rarity.rarity,
			rarityScore: rarity.rarityScore,
			rarityVersion: `${rarity.rarityVersion}:dump`,
			rarityFactors: rarity.factors as unknown as Prisma.InputJsonValue,
			attack: stats.attack,
			defense: stats.defense,
			power: stats.power,
			statsVersion: CARD_STATS_ENGINE_VERSION,
			baseValue,
			marketValue: baseValue,
			active: true,
		});
	}

	const created = cards.length ? await prisma.cardDefinition.createMany({ data: cards, skipDuplicates: true }) : { count: 0 };
	if (created.count > 0) await invalidateLibraryCache();

	return {
		insertedArticles: inserted.count,
		createdCards: created.count,
		skippedExisting: records.length - inserted.count,
		updatedViews,
	};
}

export async function importWikipediaDump(filePath: string, options: ImportOptions = {}): Promise<WikipediaDumpImportResult> {
	const batchSize = Math.min(5_000, Math.max(100, options.batchSize ?? 1_000));
	const createCards = options.createCards ?? true;
	const raw = createReadStream(filePath);
	const input = filePath.toLowerCase().endsWith(".gz") ? raw.pipe(createGunzip()) : raw;
	const lines = createInterface({ input, crlfDelay: Infinity });

	let header: z.infer<typeof headerSchema> | null = null;
	let lineNumber = 0;
	let batch: DumpArticle[] = [];
	const progress: WikipediaDumpImportProgress = {
		read: 0,
		insertedArticles: 0,
		createdCards: 0,
		skippedExisting: 0,
		updatedViews: 0,
	};

	const flush = async () => {
		const result = await flushBatch(batch, createCards);
		progress.insertedArticles += result.insertedArticles;
		progress.createdCards += result.createdCards;
		progress.skippedExisting += result.skippedExisting;
		progress.updatedViews += result.updatedViews;
		batch = [];
		await options.onProgress?.({ ...progress });
	};

	for await (const line of lines) {
		lineNumber += 1;
		if (!line.trim()) continue;
		let parsed: unknown;
		try {
			parsed = JSON.parse(line);
		} catch {
			throw new Error(`Invalid NDJSON at line ${lineNumber}`);
		}

		if (!header) {
			header = headerSchema.parse(parsed);
			continue;
		}

		const record = articleSchema.parse(parsed);
		batch.push(record);
		progress.read += 1;
		if (batch.length >= batchSize) await flush();
	}

	if (!header) throw new Error("Missing WikiCard dump header");
	if (batch.length) await flush();

	return {
		...progress,
		schemaVersion: header.schemaVersion,
		generatedAt: header.generatedAt,
	};
}
