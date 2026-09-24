import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { RARITY_ENGINE_VERSION } from "@wikicard/shared";
import { prisma } from "../src/lib/prisma.js";
import * as regradeService from "../src/services/rarity-regrade.service.js";

const { regradeStoredCard } = regradeService;

test("regrading stored signals updates rarity without replacing admin overrides", async () => {
	const suffix = randomUUID().slice(0, 8);
	const pageId = BigInt(Date.now()) * 10_000n + BigInt(Math.floor(Math.random() * 1000));
	const article = await prisma.wikipediaArticle.create({
		data: {
			pageId,
			title: `Regrade ${suffix}`,
			normalizedTitle: `regrade ${suffix}`,
			url: `https://fr.wikipedia.org/wiki/Regrade_${suffix}`,
			description: "Article avec description et signaux enregistrés.",
			extract: "Article avec description et signaux enregistrés sur Wikipédia pour permettre un reclassement vérifiable.",
			articleLength: 30_000,
			avgDailyViews90d: 8_000,
			avgDailyViews365d: 7_000,
			viewsStdDev90d: 800,
			incomingLinks: 2_000,
			referenceCount: 80,
			languageCount: 60,
			wikidataSitelinks: 90,
			ageDays: 4_000,
			franceRelevance: 0.6,
			culturalSignal: 0.4,
			historicalSignal: 0.4,
			internetSignal: 0.1,
			uniquenessSignal: 0.4,
			qualitySignal: 0.7,
			hydratedAt: new Date(),
		},
	});
	const card = await prisma.cardDefinition.create({
		data: {
			wikipediaArticleId: article.id,
			rarity: "COMMON",
			rarityScore: 0.1,
			rarityVersion: "rarity-fr-v1",
			rarityFactors: {},
			attack: 500,
			defense: 500,
			power: 500,
			statsVersion: "stats-fr-v1",
			baseValue: 100n,
			marketValue: 999n,
			rarityOverride: "COMMON",
			attackOverride: 777,
		},
	});
	try {
		assert.equal(await regradeStoredCard(card.id), true);
		const updated = await prisma.cardDefinition.findUniqueOrThrow({ where: { id: card.id } });
		assert.equal(updated.rarityVersion, RARITY_ENGINE_VERSION);
		assert.ok(updated.rarityScore > 0.1);
		assert.equal(updated.rarity, "COMMON");
		assert.equal(updated.rarityOverride, "COMMON");
		assert.equal(updated.attack, 777);
		assert.equal(updated.marketValue, 999n);
		assert.equal(await regradeStoredCard(card.id), false);
	} finally {
		await prisma.cardDefinition.delete({ where: { id: card.id } });
		await prisma.wikipediaArticle.delete({ where: { id: article.id } });
	}
});

test("bulk regrade updates an offline card and preserves its market price", async () => {
	const suffix = randomUUID().slice(0, 8);
	const article = await prisma.wikipediaArticle.create({
		data: {
			pageId: BigInt(Date.now()) * 10_000n + BigInt(Math.floor(Math.random() * 1000)),
			title: `Bulk regrade ${suffix}`,
			normalizedTitle: `bulk regrade ${suffix}`,
			url: `https://fr.wikipedia.org/wiki/Bulk_regrade_${suffix}`,
			articleLength: 180_000,
			referenceCount: 350,
			qualitySignal: 0.9,
			culturalSignal: 0.8,
			historicalSignal: 0.7,
			franceRelevance: 0.8,
			uniquenessSignal: 0.9,
		},
	});
	const card = await prisma.cardDefinition.create({
		data: {
			wikipediaArticleId: article.id,
			rarity: "BASIC",
			rarityScore: 0,
			rarityVersion: "rarity-fr-v3-cult:dump",
			rarityFactors: {},
			attack: 500,
			defense: 500,
			power: 500,
			statsVersion: "stats-fr-v1",
			baseValue: 100n,
			marketValue: 777n,
		},
	});
	try {
		assert.equal(typeof (regradeService as any).regradeStoredCardsBulkBatch, "function");
		assert.equal(await (regradeService as any).regradeStoredCardsBulkBatch([card.id]), 1);
		const updated = await prisma.cardDefinition.findUniqueOrThrow({ where: { id: card.id } });
		assert.equal(updated.rarityVersion, RARITY_ENGINE_VERSION);
		assert.ok(["LEGENDARY", "MYTHIC"].includes(updated.rarity));
		assert.equal(updated.marketValue, 777n);
	} finally {
		await prisma.cardDefinition.delete({ where: { id: card.id } });
		await prisma.wikipediaArticle.delete({ where: { id: article.id } });
	}
});

test("unhydrated dump cards are regraded from stored offline signals", async () => {
	const suffix = randomUUID().slice(0, 8);
	const article = await prisma.wikipediaArticle.create({
		data: {
			pageId: BigInt(Date.now()) * 10_000n + BigInt(Math.floor(Math.random() * 1000)),
			title: `Offline regrade ${suffix}`,
			normalizedTitle: `offline regrade ${suffix}`,
			url: `https://fr.wikipedia.org/wiki/Offline_regrade_${suffix}`,
			articleLength: 180_000,
			referenceCount: 350,
			qualitySignal: 0.9,
			culturalSignal: 0.8,
			historicalSignal: 0.7,
			franceRelevance: 0.8,
			uniquenessSignal: 0.9,
		},
	});
	const card = await prisma.cardDefinition.create({
		data: {
			wikipediaArticleId: article.id,
			rarity: "BASIC",
			rarityScore: 0,
			rarityVersion: "rarity-fr-v3-cult:dump",
			rarityFactors: {},
			attack: 500,
			defense: 500,
			power: 500,
			statsVersion: "stats-fr-v1",
			baseValue: 100n,
			marketValue: 100n,
		},
	});
	try {
		assert.equal(await regradeStoredCard(card.id), true);
		const updated = await prisma.cardDefinition.findUniqueOrThrow({ where: { id: card.id } });
		assert.equal(updated.rarityVersion, RARITY_ENGINE_VERSION);
		assert.ok(["LEGENDARY", "MYTHIC"].includes(updated.rarity));
	} finally {
		await prisma.cardDefinition.delete({ where: { id: card.id } });
		await prisma.wikipediaArticle.delete({ where: { id: article.id } });
	}
});
