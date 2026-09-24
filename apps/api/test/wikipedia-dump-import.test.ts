import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { gzipSync } from "node:zlib";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { prisma } from "../src/lib/prisma.js";
import { importWikipediaDump } from "../src/services/wikipedia-dump-import.service.js";

test("Wikipedia dump import is streaming-compatible and idempotent", async () => {
  const suffix = randomUUID().slice(0, 8);
  const pageId = Number(BigInt(Date.now()) * 1_000n + BigInt(Math.floor(Math.random() * 900)));
  const title = `Dump test ${suffix}`;
  const dir = mkdtempSync(join(tmpdir(), "wikicard-dump-"));
  const file = join(dir, "sample.wikicard.ndjson.gz");
  const header = {
    kind: "wikicard-frwiki-export",
    schemaVersion: 1,
    language: "fr",
    generatedAt: new Date().toISOString(),
  };
  const article = {
    kind: "article",
    pageId,
    title,
    normalizedTitle: title.toLocaleLowerCase("fr-FR"),
    description: "Personnalité culturelle française de test connue pour une œuvre durable.",
    extract: "Personnalité culturelle française de test connue pour une œuvre durable et documentée dans cette entrée artificielle.",
    url: `https://fr.wikipedia.org/wiki/Dump_test_${suffix}`,
    imageUrl: null,
    wikidataId: null,
    articleType: "PERSON",
    articleLength: 18_000,
    categories: ["Personnalité française", "Culture française"],
    tags: ["Personnalité française", "Culture française"],
    referenceCount: 24,
    avgDailyViews90d: 12_345.5,
    avgDailyViews365d: 9_876.25,
    viewsStdDev90d: 1_234.75,
    franceRelevance: 0.75,
    culturalSignal: 0.75,
    historicalSignal: 0.1,
    internetSignal: 0.1,
    uniquenessSignal: 0.55,
    qualitySignal: 0.62,
    rawMetadata: {
      source: "frwiki-dump",
      articleLicense: "CC BY-SA 4.0",
      imageLicense: null,
      eligibility: { eligible: true, source: "dump" },
    },
  };
  writeFileSync(file, gzipSync(Buffer.from(
    JSON.stringify(header) + "\n" + JSON.stringify(article) + "\n",
    "utf8",
  )));

  try {
    const first = await importWikipediaDump(file, { batchSize: 100, createCards: true });
    assert.equal(first.read, 1);
    assert.equal(first.insertedArticles, 1);
    assert.equal(first.createdCards, 1);

    const stored = await prisma.wikipediaArticle.findUniqueOrThrow({
      where: { pageId: BigInt(pageId) },
      include: { card: true },
    });
    assert.equal(stored.articleType, "PERSON");
    assert.equal(stored.avgDailyViews90d, 12_345.5);
    assert.equal(stored.avgDailyViews365d, 9_876.25);
    assert.equal(stored.viewsStdDev90d, 1_234.75);
    assert.equal(stored.hydratedAt, null);
    assert.equal(stored.card?.active, true);
    assert.match(stored.card?.rarityVersion ?? "", /:dump$/);
    assert.ok(Number((stored.card?.rarityFactors as any)?.longTermPopularity ?? 0) > 0);
    assert.ok(!["LEGENDARY", "MYTHIC"].includes(stored.card?.rarity ?? ""));

    const second = await importWikipediaDump(file, { batchSize: 100, createCards: true });
    assert.equal(second.read, 1);
    assert.equal(second.insertedArticles, 0);
    assert.equal(second.createdCards, 0);
    assert.equal(second.skippedExisting, 1);
    assert.equal(await prisma.cardDefinition.count({ where: { wikipediaArticleId: stored.id } }), 1);
  } finally {
    const stored = await prisma.wikipediaArticle.findUnique({ where: { pageId: BigInt(pageId) } });
    if (stored) {
      await prisma.cardDefinition.deleteMany({ where: { wikipediaArticleId: stored.id } });
      await prisma.wikipediaArticle.delete({ where: { id: stored.id } });
    }
    rmSync(dir, { recursive: true, force: true });
  }
});
