import assert from "node:assert/strict";
import { createHash, generateKeyPairSync } from "node:crypto";
import test from "node:test";
import {
	COLLECTION_EXPORT_FORMAT,
	COLLECTION_EXPORT_VERSION,
	canonicalizeCollectionJson,
	signCollectionPayload,
	verifyCollectionExport,
	verifyPortableCollectionImport,
	type CollectionExportPayload,
} from "../src/services/collection-export.service.js";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const publicJwkRaw = publicKey.export({ format: "jwk" });
assert.equal(publicJwkRaw.kty, "OKP");
assert.equal(publicJwkRaw.crv, "Ed25519");
assert.ok(publicJwkRaw.x);
const publicJwk = { kty: "OKP" as const, crv: "Ed25519" as const, x: publicJwkRaw.x };

const fixture: CollectionExportPayload = {
	format: COLLECTION_EXPORT_FORMAT,
	version: COLLECTION_EXPORT_VERSION,
	exportId: "0f10bc28-9955-4e4f-ab0c-a17806b40a15",
	issuer: { id: "https://cards.example/api", name: "WikiCard" },
	subject: { id: "https://cards.example/api:user:123", username: "alice" },
	issuedAt: "2026-09-29T06:00:00.000Z",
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
	const extension = tampered.payload.collection.cards[0]!.extensions["org.wikicard.game.v1"] as { attack: number };
	extension.attack = 999;
	assert.equal(verifyCollectionExport(tampered, publicJwk), false);
});

test("collection signature is bound to the issuer key", () => {
	const signed = signCollectionPayload(fixture, privateKey);
	const otherRaw = generateKeyPairSync("ed25519").publicKey.export({ format: "jwk" });
	assert.equal(otherRaw.kty, "OKP");
	assert.equal(otherRaw.crv, "Ed25519");
	assert.ok(otherRaw.x);
	const other = { kty: "OKP" as const, crv: "Ed25519" as const, x: otherRaw.x };
	assert.equal(verifyCollectionExport(signed, other), false);
});

test("portable import rejects an issuer before any network request when it is not trusted", async () => {
	const signed = signCollectionPayload(fixture, privateKey);
	let fetched = false;
	await assert.rejects(
		() =>
			verifyPortableCollectionImport(signed, {
				trustedIssuers: [],
				fetcher: async () => {
					fetched = true;
					return new Response();
				},
			}),
		/émetteur de collection n’est pas approuvé/
	);
	assert.equal(fetched, false);
});

test("portable import verifies an approved issuer but does not grant ownership without identity binding", async () => {
	const signed = signCollectionPayload(fixture, privateKey);
	const result = await verifyPortableCollectionImport(signed, {
		trustedIssuers: ["https://cards.example/api"],
		fetcher: async () =>
			new Response(
				JSON.stringify({
					issuer: "https://cards.example/api",
					protocol: COLLECTION_EXPORT_FORMAT,
					version: COLLECTION_EXPORT_VERSION,
					keys: [
						{
							id: signed.proof.keyId,
							use: "sig",
							alg: "EdDSA",
							kty: "OKP",
							crv: "Ed25519",
							x: publicJwk.x,
						},
					],
				}),
				{ status: 200, headers: { "content-type": "application/json" } }
			),
	});
	assert.equal(result.verified, true);
	assert.equal(result.cardCount, 1);
	assert.equal(result.ownershipImportAllowed, false);
	assert.equal(result.reason, "IDENTITY_LINK_REQUIRED");
});


test("portable import rejects WikiCard exports as backups even if the issuer is trusted", async () => {
	const signed = signCollectionPayload(
		{
			...fixture,
			issuer: { id: "http://localhost:3001", name: "WikiCard" },
			subject: { id: "http://localhost:3001:user:123", username: "alice" },
		},
		privateKey
	);
	await assert.rejects(
		() =>
			verifyPortableCollectionImport(signed, {
				trustedIssuers: ["http://localhost:3001"],
				fetcher: async () => {
					throw new Error("network should not be reached");
				},
			}),
		/exports WikiCard ne peuvent pas être réimportés/
	);
});


test("canonical JSON matches the portable protocol conformance vector", () => {
	const input = { b: 2, a: [1, 0.5], c: "hi" };
	const canonical = canonicalizeCollectionJson(input);
	assert.equal(canonical, '{"a":[1,0.5],"b":2,"c":"hi"}');
	assert.equal(
		createHash("sha256").update(canonical).digest("hex"),
		"54927d21fad3946f67210fdacd35b9eecc06842b4a0c4fcf33e382a301f7246f"
	);
});
