import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import test from "node:test";
import {
	COLLECTION_EXPORT_FORMAT,
	COLLECTION_EXPORT_VERSION,
	signCollectionPayload,
	verifyCollectionExport,
	type CollectionExportPayload,
} from "../src/services/collection-export.service.js";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const publicJwk = publicKey.export({ format: "jwk" });

const fixture: CollectionExportPayload = {
	format: COLLECTION_EXPORT_FORMAT,
	version: COLLECTION_EXPORT_VERSION,
	exportId: "0f10bc28-9955-4e4f-ab0c-a17806b40a15",
	issuer: { id: "https://cards.example/api", name: "WikiCard" },
	subject: { id: "https://cards.example/api:user:123", username: "alice" },
	issuedAt: "2026-09-28T18:00:00.000Z",
	collection: {
		count: 1,
		cards: [
			{
				id: "urn:uuid:cd010935-0063-4eaf-bca9-4d2b4ef59e66",
				instanceId: "cd010935-0063-4eaf-bca9-4d2b4ef59e66",
				serialNumber: "42",
				mintedAt: "2026-09-28T17:00:00.000Z",
				definition: {
					id: "21d59ef3-4805-49c0-b8ba-f9a81799a995",
					canonicalId: "wikidata:Q937",
					wikidataId: "Q937",
					source: { provider: "wikipedia", language: "fr", pageId: "736", url: "https://fr.wikipedia.org/wiki/Albert_Einstein" },
					presentation: { title: "Albert Einstein", description: "Physicien", imageUrl: null },
				},
				extensions: {
					"org.wikicard.game.v1": { rarity: "LEGENDARY", rarityVersion: "v1", attack: 90, defense: 80, power: 170, statsVersion: "v1" },
				},
			},
		],
	},
};

test("collection signature detects payload changes", () => {
	const signed = signCollectionPayload(fixture, privateKey);
	assert.equal(verifyCollectionExport(signed, publicJwk), true);

	const tampered = structuredClone(signed);
	tampered.payload.collection.cards[0]!.extensions["org.wikicard.game.v1"].attack = 999;
	assert.equal(verifyCollectionExport(tampered, publicJwk), false);
});

test("collection signature is bound to the issuer key", () => {
	const signed = signCollectionPayload(fixture, privateKey);
	const other = generateKeyPairSync("ed25519").publicKey.export({ format: "jwk" });
	assert.equal(verifyCollectionExport(signed, other), false);
});
