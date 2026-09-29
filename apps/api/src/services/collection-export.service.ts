import { createHash, createPrivateKey, createPublicKey, sign, verify, type KeyObject } from "node:crypto";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { env } from "../lib/config.js";
import { prisma } from "../lib/prisma.js";

export const COLLECTION_EXPORT_FORMAT = "org.wikicard.collection";
export const COLLECTION_EXPORT_VERSION = "1.0.0";
export const COLLECTION_EXPORT_CANONICALIZATION = "WIKICARD-C14N-JSON-1";
export const COLLECTION_EXPORT_SIGNATURE_CONTEXT = "WikiCard Collection Export v1\n";

export type CollectionExportPayload = {
	format: typeof COLLECTION_EXPORT_FORMAT;
	version: typeof COLLECTION_EXPORT_VERSION;
	exportId: string;
	issuer: {
		id: string;
		name: string;
	};
	subject: {
		id: string;
		username: string;
	};
	issuedAt: string;
	collection: {
		count: number;
		cards: Array<{
			id: string;
			instanceId: string;
			serialNumber: string;
			mintedAt: string;
			definition: {
				id: string;
				canonicalId: string;
				wikidataId: string | null;
				source: {
					provider: "wikipedia";
					language: string;
					pageId: string;
					url: string;
				};
				presentation: {
					title: string;
					description: string | null;
					imageUrl: string | null;
				};
			};
			extensions: Record<string, unknown> & {
				"org.wikicard.game.v1"?: {
					rarity: string;
					rarityVersion: string;
					attack: number;
					defense: number;
					power: number;
					statsVersion: string;
				};
			};
		}>;
	};
};

export type SignedCollectionExport = {
	payload: CollectionExportPayload;
	proof: {
		type: "Ed25519Signature";
		algorithm: "Ed25519";
		canonicalization: typeof COLLECTION_EXPORT_CANONICALIZATION;
		keyId: string;
		payloadHash: string;
		signature: string;
	};
};

export type PublicJwk = {
	kty: "OKP";
	crv: "Ed25519";
	x: string;
};

const portableCardSchema = z
	.object({
		id: z.string().min(1).max(256),
		instanceId: z.string().uuid(),
		serialNumber: z.string().regex(/^[0-9]+$/).max(40),
		mintedAt: z.string().datetime(),
		definition: z
			.object({
				id: z.string().uuid(),
				canonicalId: z.string().min(1).max(256),
				wikidataId: z.string().regex(/^Q[1-9][0-9]*$/).nullable(),
				source: z
					.object({
						provider: z.literal("wikipedia"),
						language: z.string().min(2).max(16),
						pageId: z.string().regex(/^[0-9]+$/).max(40),
						url: z.string().url().max(2048),
					})
					.strict(),
				presentation: z
					.object({
						title: z.string().max(1000),
						description: z.string().max(5000).nullable(),
						imageUrl: z.string().max(4096).nullable(),
					})
					.strict(),
			})
			.strict(),
		extensions: z.record(z.string().max(200), z.unknown()),
	})
	.strict();

const portableCollectionEnvelopeSchema = z
	.object({
		payload: z
			.object({
				format: z.literal(COLLECTION_EXPORT_FORMAT),
				version: z.literal(COLLECTION_EXPORT_VERSION),
				exportId: z.string().uuid(),
				issuer: z.object({ id: z.string().url().max(2048), name: z.string().min(1).max(200) }).strict(),
				subject: z.object({ id: z.string().min(1).max(2048), username: z.string().min(1).max(200) }).strict(),
				issuedAt: z.string().datetime(),
				collection: z
					.object({
						count: z.number().int().min(0).max(20_000),
						cards: z.array(portableCardSchema).max(20_000),
					})
					.strict(),
			})
			.strict(),
		proof: z
			.object({
				type: z.literal("Ed25519Signature"),
				algorithm: z.literal("Ed25519"),
				canonicalization: z.literal(COLLECTION_EXPORT_CANONICALIZATION),
				keyId: z.string().regex(/^ed25519-sha256-[A-Za-z0-9_-]+$/).max(160),
				payloadHash: z.string().regex(/^[A-Za-z0-9_-]+$/).max(128),
				signature: z.string().regex(/^[A-Za-z0-9_-]+$/).max(256),
			})
			.strict(),
	})
	.strict();

const issuerDocumentSchema = z
	.object({
		issuer: z.string().url().max(2048),
		protocol: z.literal(COLLECTION_EXPORT_FORMAT),
		version: z.literal(COLLECTION_EXPORT_VERSION),
		keys: z
			.array(
				z
					.object({
						id: z.string().max(160),
						use: z.literal("sig"),
						alg: z.literal("EdDSA"),
						kty: z.literal("OKP"),
						crv: z.literal("Ed25519"),
						x: z.string().regex(/^[A-Za-z0-9_-]+$/).max(128),
					})
					.strict()
			)
			.max(32),
		authorization: z
			.object({
				protocol: z.literal("WIKICARD-AUTH-CODE-1"),
				authorizationEndpoint: z.string().url().max(2048),
				tokenEndpoint: z.string().url().max(2048),
				collectionEndpoint: z.string().url().max(2048),
				codeChallengeMethods: z.array(z.literal("S256")).min(1).max(4),
			})
			.strict()
			.optional(),
	})
	.passthrough();

function normalizeIssuer(value: string): string {
	return value.replace(/\/+$/, "");
}

const issuerDocumentCache = new Map<string, { expiresAt: number; value: z.infer<typeof issuerDocumentSchema> }>();

async function loadIssuerDocument(issuer: string, fetcher: typeof fetch, cacheable: boolean) {
	if (cacheable) {
		const cached = issuerDocumentCache.get(issuer);
		if (cached && cached.expiresAt > Date.now()) return cached.value;
	}
	let raw: unknown;
	try {
		const response = await fetcher(`${issuer}/.well-known/wikicard-issuer.json`, {
			headers: { accept: "application/json" },
			redirect: "error",
			signal: AbortSignal.timeout(5_000),
		});
		if (!response.ok) throw new Error(`Issuer discovery failed with HTTP ${response.status}`);
		const body = await response.text();
		if (body.length > 65_536) throw new Error("Issuer discovery document is too large");
		raw = JSON.parse(body);
	} catch {
		throw Object.assign(new Error("Impossible de vérifier l’autorité ayant signé cette collection"), { statusCode: 502 });
	}
	const parsed = issuerDocumentSchema.safeParse(raw);
	if (!parsed.success || normalizeIssuer(parsed.data.issuer) !== issuer) {
		throw Object.assign(new Error("Le document d’autorité de l’émetteur est invalide"), { statusCode: 422 });
	}
	if (cacheable) issuerDocumentCache.set(issuer, { expiresAt: Date.now() + 5 * 60_000, value: parsed.data });
	return parsed.data;
}

function base64url(input: Buffer): string {
	return input.toString("base64url");
}

function canonicalizeNumber(value: number): string {
	if (!Number.isFinite(value)) throw new TypeError("Collection export cannot contain non-finite numbers");
	return JSON.stringify(value);
}

export function canonicalizeCollectionJson(value: unknown): string {
	if (value === null) return "null";
	if (typeof value === "string") return JSON.stringify(value);
	if (typeof value === "number") return canonicalizeNumber(value);
	if (typeof value === "boolean") return value ? "true" : "false";
	if (Array.isArray(value)) return `[${value.map((entry) => canonicalizeCollectionJson(entry)).join(",")}]`;
	if (typeof value === "object") {
		const record = value as Record<string, unknown>;
		const entries = Object.keys(record)
			.sort()
			.map((key) => `${JSON.stringify(key)}:${canonicalizeCollectionJson(record[key])}`);
		return `{${entries.join(",")}}`;
	}
	throw new TypeError(`Unsupported value in collection export: ${typeof value}`);
}

function signatureInput(payload: CollectionExportPayload): Buffer {
	return Buffer.from(COLLECTION_EXPORT_SIGNATURE_CONTEXT + canonicalizeCollectionJson(payload), "utf8");
}

function publicJwkFromPrivateKey(privateKey: KeyObject): PublicJwk {
	const jwk = createPublicKey(privateKey).export({ format: "jwk" });
	if (jwk.kty !== "OKP" || jwk.crv !== "Ed25519" || !jwk.x) {
		throw new Error("Collection export signing key must be Ed25519");
	}
	return { kty: "OKP", crv: "Ed25519", x: jwk.x };
}

function keyIdForJwk(jwk: PublicJwk): string {
	const canonicalJwk = canonicalizeCollectionJson({ crv: jwk.crv, kty: jwk.kty, x: jwk.x });
	const digest = base64url(createHash("sha256").update(canonicalJwk).digest());
	return `ed25519-sha256-${digest}`;
}

function configuredPrivateKey(): KeyObject {
	if (!env.COLLECTION_EXPORT_PRIVATE_KEY_BASE64) {
		throw Object.assign(new Error("Collection export signing is not configured"), { statusCode: 503 });
	}
	try {
		return createPrivateKey({
			key: Buffer.from(env.COLLECTION_EXPORT_PRIVATE_KEY_BASE64, "base64"),
			format: "der",
			type: "pkcs8",
		});
	} catch {
		throw Object.assign(new Error("Collection export signing key is invalid"), { statusCode: 503 });
	}
}

function normalizedIssuer(): string {
	return env.COLLECTION_EXPORT_ISSUER.replace(/\/+$/, "");
}

function sourceLanguage(url: string): string {
	try {
		const firstLabel = new URL(url).hostname.split(".")[0];
		return firstLabel && /^[a-z0-9-]{2,16}$/i.test(firstLabel) ? firstLabel.toLowerCase() : "und";
	} catch {
		return "und";
	}
}

export function signCollectionPayload(payload: CollectionExportPayload, privateKey: KeyObject = configuredPrivateKey()): SignedCollectionExport {
	const publicJwk = publicJwkFromPrivateKey(privateKey);
	const keyId = keyIdForJwk(publicJwk);
	const canonical = signatureInput(payload);
	return {
		payload,
		proof: {
			type: "Ed25519Signature",
			algorithm: "Ed25519",
			canonicalization: COLLECTION_EXPORT_CANONICALIZATION,
			keyId,
			payloadHash: base64url(createHash("sha256").update(canonical).digest()),
			signature: base64url(sign(null, canonical, privateKey)),
		},
	};
}

export function verifyCollectionExport(exported: SignedCollectionExport, publicJwk: PublicJwk): boolean {
	if (
		exported.payload.format !== COLLECTION_EXPORT_FORMAT ||
		exported.payload.version !== COLLECTION_EXPORT_VERSION ||
		exported.proof.type !== "Ed25519Signature" ||
		exported.proof.algorithm !== "Ed25519" ||
		exported.proof.canonicalization !== COLLECTION_EXPORT_CANONICALIZATION ||
		exported.proof.keyId !== keyIdForJwk(publicJwk)
	) {
		return false;
	}
	try {
		const canonical = signatureInput(exported.payload);
		const expectedHash = base64url(createHash("sha256").update(canonical).digest());
		if (expectedHash !== exported.proof.payloadHash) return false;
		const key = createPublicKey({ key: publicJwk, format: "jwk" });
		return verify(null, canonical, key, Buffer.from(exported.proof.signature, "base64url"));
	} catch {
		return false;
	}
}

export type CollectionImportVerification = {
	verified: true;
	issuer: string;
	issuerName: string;
	subjectId: string;
	subjectUsername: string;
	issuedAt: string;
	cardCount: number;
	payloadHash: string;
	authorization: {
		protocol: "WIKICARD-AUTH-CODE-1";
		authorizationEndpoint: string;
		tokenEndpoint: string;
		collectionEndpoint: string;
		codeChallengeMethods: ["S256", ...Array<"S256">];
	} | null;
	ownershipImportAllowed: false;
	reason: "IDENTITY_LINK_REQUIRED";
};

export async function verifyPortableCollectionImport(
	value: unknown,
	options: {
		trustedIssuers?: string[];
		fetcher?: typeof fetch;
	} = {}
): Promise<CollectionImportVerification> {
	const parsed = portableCollectionEnvelopeSchema.safeParse(value);
	if (!parsed.success) {
		throw Object.assign(new Error("Fichier de collection invalide ou version non supportée"), { statusCode: 400 });
	}
	const exported = parsed.data as unknown as SignedCollectionExport;
	const issuer = normalizeIssuer(exported.payload.issuer.id);
	if (issuer === normalizedIssuer()) {
		throw Object.assign(new Error("Les exports WikiCard ne peuvent pas être réimportés dans WikiCard"), { statusCode: 409 });
	}
	const issuerUrl = new URL(issuer);
	if (env.NODE_ENV === "production" && issuerUrl.protocol !== "https:") {
		throw Object.assign(new Error("Les imports externes doivent utiliser un émetteur HTTPS"), { statusCode: 403 });
	}
	const trustedIssuers = (options.trustedIssuers ?? env.COLLECTION_IMPORT_TRUSTED_ISSUERS).map(normalizeIssuer);
	if (!trustedIssuers.includes(issuer)) {
		throw Object.assign(new Error("Cet émetteur de collection n’est pas approuvé par WikiCard"), { statusCode: 403 });
	}

	if (exported.payload.collection.count !== exported.payload.collection.cards.length) {
		throw Object.assign(new Error("Le nombre de cartes annoncé ne correspond pas au contenu du fichier"), { statusCode: 400 });
	}
	const instanceIds = new Set<string>();
	for (const card of exported.payload.collection.cards) {
		if (instanceIds.has(card.instanceId)) {
			throw Object.assign(new Error("Le fichier contient des identifiants de cartes dupliqués"), { statusCode: 400 });
		}
		instanceIds.add(card.instanceId);
		const expectedCanonicalId = card.definition.wikidataId
			? `wikidata:${card.definition.wikidataId}`
			: `wikipedia:${card.definition.source.language}:${card.definition.source.pageId}`;
		if (card.definition.canonicalId !== expectedCanonicalId) {
			throw Object.assign(new Error("Une carte contient une identité canonique incohérente"), { statusCode: 400 });
		}
	}

	const issuedAt = Date.parse(exported.payload.issuedAt);
	if (!Number.isFinite(issuedAt) || issuedAt > Date.now() + 5 * 60_000) {
		throw Object.assign(new Error("La date de l’export est invalide"), { statusCode: 400 });
	}

	const fetcher = options.fetcher ?? fetch;
	const issuerDocument = await loadIssuerDocument(issuer, fetcher, !options.fetcher);
	const signingKey = issuerDocument.keys.find((key) => key.id === exported.proof.keyId);
	if (!signingKey) {
		throw Object.assign(new Error("La clé utilisée pour signer cet export n’est plus publiée par l’émetteur"), { statusCode: 422 });
	}
	const publicJwk: PublicJwk = { kty: "OKP", crv: "Ed25519", x: signingKey.x };
	if (!verifyCollectionExport(exported, publicJwk)) {
		throw Object.assign(new Error("La signature de cette collection est invalide"), { statusCode: 422 });
	}

	return {
		verified: true,
		issuer,
		issuerName: exported.payload.issuer.name,
		subjectId: exported.payload.subject.id,
		subjectUsername: exported.payload.subject.username,
		issuedAt: exported.payload.issuedAt,
		cardCount: exported.payload.collection.cards.length,
		payloadHash: exported.proof.payloadHash,
		authorization: issuerDocument.authorization ?? null,
		ownershipImportAllowed: false,
		reason: "IDENTITY_LINK_REQUIRED",
	};
}

export function getCollectionIssuerDocument() {
	const privateKey = configuredPrivateKey();
	const jwk = publicJwkFromPrivateKey(privateKey);
	const issuer = normalizedIssuer();
	const keyId = keyIdForJwk(jwk);
	return {
		issuer,
		protocol: COLLECTION_EXPORT_FORMAT,
		version: COLLECTION_EXPORT_VERSION,
		keys: [
			{
				id: keyId,
				use: "sig",
				alg: "EdDSA",
				kty: jwk.kty,
				crv: jwk.crv,
				x: jwk.x,
			},
		],
		verification: {
			signatureContext: COLLECTION_EXPORT_SIGNATURE_CONTEXT.trimEnd(),
			canonicalization: COLLECTION_EXPORT_CANONICALIZATION,
			schema: `${issuer}/.well-known/wikicard-collection-schema.json`,
		},
		authorization: {
			protocol: "WIKICARD-AUTH-CODE-1",
			authorizationEndpoint: `${env.WEB_ORIGIN}/collection/authorize`,
			tokenEndpoint: `${issuer}/collection-transfer/token`,
			collectionEndpoint: `${issuer}/collection-transfer/current`,
			codeChallengeMethods: ["S256"],
		},
		contact: {
			discord: "alexistb2904",
			email: "wikicard@alexistb.com",
		},
	};
}

export const COLLECTION_EXPORT_SCHEMA = {
	"$schema": "https://json-schema.org/draft/2020-12/schema",
	"$id": "urn:wikicard:schema:collection-export:1.0.0",
	title: "WikiCard Portable Collection Export v1",
	type: "object",
	required: ["payload", "proof"],
	additionalProperties: false,
	properties: {
		payload: {
			type: "object",
			required: ["format", "version", "exportId", "issuer", "subject", "issuedAt", "collection"],
			additionalProperties: false,
			properties: {
				format: { const: COLLECTION_EXPORT_FORMAT },
				version: { const: COLLECTION_EXPORT_VERSION },
				exportId: { type: "string", format: "uuid" },
				issuer: {
					type: "object",
					required: ["id", "name"],
					additionalProperties: false,
					properties: { id: { type: "string", format: "uri" }, name: { type: "string" } },
				},
				subject: {
					type: "object",
					required: ["id", "username"],
					additionalProperties: false,
					properties: { id: { type: "string" }, username: { type: "string" } },
				},
				issuedAt: { type: "string", format: "date-time" },
				collection: {
					type: "object",
					required: ["count", "cards"],
					additionalProperties: false,
					properties: {
						count: { type: "integer", minimum: 0 },
						cards: {
							type: "array",
							items: {
								type: "object",
								required: ["id", "instanceId", "serialNumber", "mintedAt", "definition", "extensions"],
								additionalProperties: false,
								properties: {
									id: { type: "string" },
									instanceId: { type: "string", format: "uuid" },
									serialNumber: { type: "string", pattern: "^[0-9]+$" },
									mintedAt: { type: "string", format: "date-time" },
									definition: {
										type: "object",
										required: ["id", "canonicalId", "wikidataId", "source", "presentation"],
										additionalProperties: false,
										properties: {
											id: { type: "string", format: "uuid" },
											canonicalId: { type: "string" },
											wikidataId: { type: ["string", "null"], pattern: "^Q[1-9][0-9]*$" },
											source: {
												type: "object",
												required: ["provider", "language", "pageId", "url"],
												additionalProperties: false,
												properties: {
													provider: { const: "wikipedia" },
													language: { type: "string" },
													pageId: { type: "string", pattern: "^[0-9]+$" },
													url: { type: "string", format: "uri" },
												},
											},
											presentation: {
												type: "object",
												required: ["title", "description", "imageUrl"],
												additionalProperties: false,
												properties: {
													title: { type: "string" },
													description: { type: ["string", "null"] },
													imageUrl: { type: ["string", "null"] },
												},
											},
										},
									},
									extensions: {
										type: "object",
										additionalProperties: true,
										properties: {
											"org.wikicard.game.v1": {
												type: "object",
												required: ["rarity", "rarityVersion", "attack", "defense", "power", "statsVersion"],
												additionalProperties: false,
												properties: {
													rarity: { type: "string" },
													rarityVersion: { type: "string" },
													attack: { type: "integer" },
													defense: { type: "integer" },
													power: { type: "integer" },
													statsVersion: { type: "string" },
												},
											},
										},
									},
								},
							},
						},
					},
				},
			},
		},
		proof: {
			type: "object",
			required: ["type", "algorithm", "canonicalization", "keyId", "payloadHash", "signature"],
			additionalProperties: false,
			properties: {
				type: { const: "Ed25519Signature" },
				algorithm: { const: "Ed25519" },
				canonicalization: { const: COLLECTION_EXPORT_CANONICALIZATION },
				keyId: { type: "string", pattern: "^ed25519-sha256-" },
				payloadHash: { type: "string", pattern: "^[A-Za-z0-9_-]+$" },
				signature: { type: "string", pattern: "^[A-Za-z0-9_-]+$" },
			},
		},
	},
} as const;

export async function buildSignedCollectionExport(userId: string): Promise<SignedCollectionExport> {
	const issuer = normalizedIssuer();
	const [user, cards] = await Promise.all([
		prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, username: true } }),
		prisma.cardInstance.findMany({
			where: { ownerId: userId, recycledAt: null },
			orderBy: [{ serialNumber: "asc" }, { id: "asc" }],
			select: {
				id: true,
				serialNumber: true,
				mintedAt: true,
				definition: {
					select: {
						id: true,
						rarity: true,
						rarityVersion: true,
						attack: true,
						defense: true,
						power: true,
						statsVersion: true,
						article: {
							select: {
								pageId: true,
								wikidataId: true,
								title: true,
								description: true,
								url: true,
								imageUrl: true,
							},
						},
					},
				},
			},
		}),
	]);

	const issuedAt = new Date().toISOString();
	const payload: CollectionExportPayload = {
		format: COLLECTION_EXPORT_FORMAT,
		version: COLLECTION_EXPORT_VERSION,
		exportId: randomUUID(),
		issuer: { id: issuer, name: "WikiCard" },
		subject: { id: `${issuer}:user:${user.id}`, username: user.username },
		issuedAt,
		collection: {
			count: cards.length,
			cards: cards.map((card) => {
				const article = card.definition.article;
				const canonicalId = article.wikidataId ? `wikidata:${article.wikidataId}` : `wikipedia:${sourceLanguage(article.url)}:${article.pageId}`;
				return {
					id: `urn:uuid:${card.id}`,
					instanceId: card.id,
					serialNumber: card.serialNumber.toString(),
					mintedAt: card.mintedAt.toISOString(),
					definition: {
						id: card.definition.id,
						canonicalId,
						wikidataId: article.wikidataId,
						source: {
							provider: "wikipedia" as const,
							language: sourceLanguage(article.url),
							pageId: article.pageId.toString(),
							url: article.url,
						},
						presentation: {
							title: article.title,
							description: article.description,
							imageUrl: article.imageUrl,
						},
					},
					extensions: {
						"org.wikicard.game.v1": {
							rarity: card.definition.rarity,
							rarityVersion: card.definition.rarityVersion,
							attack: card.definition.attack,
							defense: card.definition.defense,
							power: card.definition.power,
							statsVersion: card.definition.statsVersion,
						},
					},
				};
			}),
		},
	};

	return signCollectionPayload(payload);
}
