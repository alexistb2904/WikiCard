import { createHash, createPrivateKey, createPublicKey, randomUUID, sign, timingSafeEqual, verify } from "node:crypto";
import { z } from "zod";
import { env } from "../lib/config.js";
import { prisma } from "../lib/prisma.js";
import { redis } from "../lib/redis.js";
import { hashToken, secureToken } from "../lib/security.js";
import { enforceProtocolPartnerRateLimit, enforceRedisRateLimit } from "../lib/rate-limit.js";
import {
	buildSignedCollectionExport,
	canonicalizeCollectionJson,
	verifyPortableCollectionImport,
	type PublicJwk,
	type SignedCollectionExport,
} from "./collection-export.service.js";

const AUTH_PROTOCOL = "WIKICARD-AUTH-CODE-1";
const AUTHORIZATION_FORMAT = "org.wikicard.collection-import-authorization";
const AUTHORIZATION_VERSION = "1.0.0";
const AUTHORIZATION_CONTEXT = "WikiCard Collection Import Authorization v1\n";
const AUTH_CODE_TTL_SECONDS = 180;
const ACCESS_TOKEN_TTL_SECONDS = 300;
const IMPORT_STATE_TTL_SECONDS = 600;
const LIVE_COLLECTION_MAX_AGE_MS = 2 * 60_000;

const authorizeSchema = z
	.object({
		client_id: z.string().url().max(2048),
		redirect_uri: z.string().url().max(2048),
		response_type: z.literal("code"),
		scope: z.literal("collection:read"),
		state: z.string().min(32).max(512),
		code_challenge: z.string().regex(/^[A-Za-z0-9_-]{43,128}$/),
		code_challenge_method: z.literal("S256"),
		subject_id: z.string().min(1).max(2048),
		destination_account: z.string().min(1).max(2048),
		export_hash: z.string().regex(/^[A-Za-z0-9_-]+$/).max(128),
	})
	.strict();

const tokenSchema = z
	.object({
		grant_type: z.literal("authorization_code"),
		code: z.string().min(32).max(512),
		client_id: z.string().url().max(2048),
		redirect_uri: z.string().url().max(2048),
		code_verifier: z.string().regex(/^[A-Za-z0-9_-]{43,128}$/),
	})
	.strict();

const issuerKeyDocumentSchema = z
	.object({
		issuer: z.string().url(),
		protocol: z.literal("org.wikicard.collection"),
		version: z.literal("1.0.0"),
		keys: z.array(
			z
				.object({
					id: z.string(),
					use: z.literal("sig"),
					alg: z.literal("EdDSA"),
					kty: z.literal("OKP"),
					crv: z.literal("Ed25519"),
					x: z.string().regex(/^[A-Za-z0-9_-]+$/),
				})
				.strict()
		),
	})
	.passthrough();

const tokenResponseSchema = z
	.object({
		access_token: z.string().min(32),
		token_type: z.literal("Bearer"),
		expires_in: z.number().int().positive().max(900),
		scope: z.literal("collection:read"),
	})
	.strict();

const authorizationPayloadSchema = z
	.object({
		format: z.literal(AUTHORIZATION_FORMAT),
		version: z.literal(AUTHORIZATION_VERSION),
		authorizationId: z.string().uuid(),
		issuer: z.string().url(),
		subjectId: z.string(),
		audience: z.string().url(),
		destinationAccount: z.string(),
		requestedExportHash: z.string(),
		liveCollectionHash: z.string(),
		issuedAt: z.string().datetime(),
		expiresAt: z.string().datetime(),
	})
	.strict();

const authorizationEnvelopeSchema = z
	.object({
		payload: authorizationPayloadSchema,
		proof: z
			.object({
				type: z.literal("Ed25519Signature"),
				algorithm: z.literal("Ed25519"),
				canonicalization: z.literal("WIKICARD-C14N-JSON-1"),
				keyId: z.string(),
				payloadHash: z.string(),
				signature: z.string(),
			})
			.strict(),
	})
	.strict();

const liveTransferResponseSchema = z
	.object({
		authorization: authorizationEnvelopeSchema,
		collection: z.unknown(),
	})
	.strict();

type StoredAuthCode = {
	userId: string;
	clientId: string;
	redirectUri: string;
	subjectId: string;
	destinationAccount: string;
	requestedExportHash: string;
	codeChallenge: string;
};

type StoredAccessToken = {
	userId: string;
	clientId: string;
	subjectId: string;
	destinationAccount: string;
	requestedExportHash: string;
};

type StoredImportState = {
	userId: string;
	issuer: string;
	subjectId: string;
	destinationAccount: string;
	originalExportHash: string;
	codeVerifier: string;
	tokenEndpoint: string;
	collectionEndpoint: string;
};

function normalizeUrl(value: string) {
	return value.replace(/\/+$/, "");
}

function localIssuer() {
	return normalizeUrl(env.COLLECTION_EXPORT_ISSUER);
}

function localSubjectId(userId: string) {
	return `${localIssuer()}:user:${userId}`;
}

function authCodeKey(code: string) {
	return `wikicard:collection-transfer:code:${hashToken(code)}`;
}

function accessTokenKey(token: string) {
	return `wikicard:collection-transfer:token:${hashToken(token)}`;
}

function importStateKey(state: string) {
	return `wikicard:collection-import:state:${hashToken(state)}`;
}

function pkceChallenge(verifier: string) {
	return createHash("sha256").update(verifier).digest("base64url");
}

function constantTimeEqual(left: string, right: string) {
	const a = Buffer.from(left);
	const b = Buffer.from(right);
	return a.length === b.length && timingSafeEqual(a, b);
}

async function readJsonLimited(response: Response, maxBytes: number): Promise<unknown> {
	const declared = Number(response.headers.get("content-length") ?? "0");
	if (Number.isFinite(declared) && declared > maxBytes) {
		throw Object.assign(new Error("Réponse distante trop volumineuse"), { statusCode: 502 });
	}
	if (!response.body) {
		const text = await response.text();
		if (Buffer.byteLength(text, "utf8") > maxBytes) {
			throw Object.assign(new Error("Réponse distante trop volumineuse"), { statusCode: 502 });
		}
		return JSON.parse(text);
	}

	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		if (!value) continue;
		total += value.byteLength;
		if (total > maxBytes) {
			await reader.cancel("response too large").catch(() => undefined);
			throw Object.assign(new Error("Réponse distante trop volumineuse"), { statusCode: 502 });
		}
		chunks.push(value);
	}
	return JSON.parse(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("utf8"));
}

function configuredPrivateKey() {
	if (!env.COLLECTION_EXPORT_PRIVATE_KEY_BASE64) {
		throw Object.assign(new Error("Collection signing is not configured"), { statusCode: 503 });
	}
	try {
		return createPrivateKey({
			key: Buffer.from(env.COLLECTION_EXPORT_PRIVATE_KEY_BASE64, "base64"),
			format: "der",
			type: "pkcs8",
		});
	} catch {
		throw Object.assign(new Error("Collection signing key is invalid"), { statusCode: 503 });
	}
}

function publicJwk(privateKey = configuredPrivateKey()): PublicJwk {
	const jwk = createPublicKey(privateKey).export({ format: "jwk" });
	if (jwk.kty !== "OKP" || jwk.crv !== "Ed25519" || !jwk.x) throw new Error("Collection signing key must be Ed25519");
	return { kty: "OKP", crv: "Ed25519", x: jwk.x };
}

function keyId(jwk: PublicJwk) {
	const canonical = canonicalizeCollectionJson({ crv: jwk.crv, kty: jwk.kty, x: jwk.x });
	return `ed25519-sha256-${createHash("sha256").update(canonical).digest("base64url")}`;
}

function authorizationInput(payload: z.infer<typeof authorizationPayloadSchema>) {
	return Buffer.from(AUTHORIZATION_CONTEXT + canonicalizeCollectionJson(payload), "utf8");
}

function signAuthorizationPayload(payload: z.infer<typeof authorizationPayloadSchema>) {
	const privateKey = configuredPrivateKey();
	const jwk = publicJwk(privateKey);
	const input = authorizationInput(payload);
	return {
		payload,
		proof: {
			type: "Ed25519Signature" as const,
			algorithm: "Ed25519" as const,
			canonicalization: "WIKICARD-C14N-JSON-1" as const,
			keyId: keyId(jwk),
			payloadHash: createHash("sha256").update(input).digest("base64url"),
			signature: sign(null, input, privateKey).toString("base64url"),
		},
	};
}

function verifyAuthorizationEnvelope(value: unknown, jwk: PublicJwk) {
	const parsed = authorizationEnvelopeSchema.safeParse(value);
	if (!parsed.success) return null;
	const envelope = parsed.data;
	if (envelope.proof.keyId !== keyId(jwk)) return null;
	const input = authorizationInput(envelope.payload);
	const expectedHash = createHash("sha256").update(input).digest("base64url");
	if (!constantTimeEqual(expectedHash, envelope.proof.payloadHash)) return null;
	try {
		const key = createPublicKey({ key: jwk, format: "jwk" });
		if (!verify(null, input, key, Buffer.from(envelope.proof.signature, "base64url"))) return null;
		return envelope;
	} catch {
		return null;
	}
}

function trustedClient(clientId: string) {
	return env.COLLECTION_TRANSFER_TRUSTED_CLIENTS.includes(normalizeUrl(clientId));
}

function expectedCallback(clientId: string) {
	return `${normalizeUrl(clientId)}/collection-transfer/callback`;
}

function validateAuthorizationRequest(userId: string, input: unknown) {
	const request = authorizeSchema.parse(input);
	const clientId = normalizeUrl(request.client_id);
	if (!trustedClient(clientId)) {
		throw Object.assign(new Error("Cette application n’est pas autorisée à demander votre collection WikiCard"), { statusCode: 403 });
	}
	if (env.NODE_ENV === "production" && new URL(clientId).protocol !== "https:") {
		throw Object.assign(new Error("Le client de transfert doit utiliser HTTPS"), { statusCode: 403 });
	}
	if (request.redirect_uri !== expectedCallback(clientId)) {
		throw Object.assign(new Error("URI de retour du client invalide"), { statusCode: 400 });
	}
	if (!request.destination_account.startsWith(`${clientId}:user:`)) {
		throw Object.assign(new Error("Le compte destination ne correspond pas au client autorisé"), { statusCode: 400 });
	}
	const subjectId = localSubjectId(userId);
	if (request.subject_id !== subjectId) {
		throw Object.assign(new Error("Cette demande d’import ne correspond pas au compte WikiCard connecté"), { statusCode: 403 });
	}
	return { request, clientId, subjectId };
}

export function inspectCollectionTransferRequest(userId: string, input: unknown) {
	const { request, clientId } = validateAuthorizationRequest(userId, input);
	return {
		clientId,
		clientHost: new URL(clientId).hostname,
		scope: request.scope,
		codeExpiresIn: AUTH_CODE_TTL_SECONDS,
	};
}

export async function authorizeCollectionTransfer(userId: string, input: unknown) {
	const { request, clientId, subjectId } = validateAuthorizationRequest(userId, input);

	const code = secureToken(32);
	const stored: StoredAuthCode = {
		userId,
		clientId,
		redirectUri: request.redirect_uri,
		subjectId,
		destinationAccount: request.destination_account,
		requestedExportHash: request.export_hash,
		codeChallenge: request.code_challenge,
	};
	await redis.set(authCodeKey(code), JSON.stringify(stored), "EX", AUTH_CODE_TTL_SECONDS, "NX");

	const redirect = new URL(request.redirect_uri);
	redirect.searchParams.set("code", code);
	redirect.searchParams.set("state", request.state);
	return { redirectUrl: redirect.toString(), expiresIn: AUTH_CODE_TTL_SECONDS };
}

export async function exchangeCollectionTransferCode(input: unknown, requesterIp?: string) {
	const parsed = tokenSchema.safeParse(input);
	if (!parsed.success) {
		if (requesterIp) {
			await enforceRedisRateLimit({
				scope: "collection-protocol:untrusted-token",
				key: requesterIp,
				max: 60,
			});
		}
		throw parsed.error;
	}
	const request = parsed.data;
	const clientId = normalizeUrl(request.client_id);
	if (!trustedClient(clientId)) {
		if (requesterIp) {
			await enforceRedisRateLimit({
				scope: "collection-protocol:untrusted-token",
				key: requesterIp,
				max: 60,
			});
		}
		throw Object.assign(new Error("Client de transfert non autorisé"), { statusCode: 403 });
	}
	await enforceProtocolPartnerRateLimit(clientId, "token");

	const raw = await redis.getdel(authCodeKey(request.code));
	if (!raw) throw Object.assign(new Error("Code d’autorisation invalide ou expiré"), { statusCode: 400 });
	const stored = JSON.parse(raw) as StoredAuthCode;
	if (normalizeUrl(request.client_id) !== stored.clientId || request.redirect_uri !== stored.redirectUri) {
		throw Object.assign(new Error("Client d’autorisation invalide"), { statusCode: 400 });
	}
	if (!constantTimeEqual(pkceChallenge(request.code_verifier), stored.codeChallenge)) {
		throw Object.assign(new Error("Vérification PKCE invalide"), { statusCode: 400 });
	}

	const accessToken = secureToken(48);
	const token: StoredAccessToken = {
		userId: stored.userId,
		clientId: stored.clientId,
		subjectId: stored.subjectId,
		destinationAccount: stored.destinationAccount,
		requestedExportHash: stored.requestedExportHash,
	};
	await redis.set(accessTokenKey(accessToken), JSON.stringify(token), "EX", ACCESS_TOKEN_TTL_SECONDS, "NX");
	return { access_token: accessToken, token_type: "Bearer" as const, expires_in: ACCESS_TOKEN_TTL_SECONDS, scope: "collection:read" as const };
}

export async function consumeLiveCollectionTransfer(accessToken: string, requesterIp?: string) {
	const tokenKey = accessTokenKey(accessToken);
	const previewRaw = await redis.get(tokenKey);
	if (!previewRaw) {
		if (requesterIp) {
			await enforceRedisRateLimit({
				scope: "collection-protocol:invalid-current",
				key: requesterIp,
				max: 60,
			});
		}
		throw Object.assign(new Error("Jeton de collection invalide ou expiré"), { statusCode: 401 });
	}
	const preview = JSON.parse(previewRaw) as StoredAccessToken;
	await enforceProtocolPartnerRateLimit(preview.clientId, "current");

	const raw = await redis.getdel(tokenKey);
	if (!raw) throw Object.assign(new Error("Jeton de collection invalide ou expiré"), { statusCode: 401 });
	const stored = JSON.parse(raw) as StoredAccessToken;
	const collection = await buildSignedCollectionExport(stored.userId);
	const now = Date.now();
	const payload = authorizationPayloadSchema.parse({
		format: AUTHORIZATION_FORMAT,
		version: AUTHORIZATION_VERSION,
		authorizationId: randomUUID(),
		issuer: localIssuer(),
		subjectId: stored.subjectId,
		audience: stored.clientId,
		destinationAccount: stored.destinationAccount,
		requestedExportHash: stored.requestedExportHash,
		liveCollectionHash: collection.proof.payloadHash,
		issuedAt: new Date(now).toISOString(),
		expiresAt: new Date(now + ACCESS_TOKEN_TTL_SECONDS * 1000).toISOString(),
	});
	return { authorization: signAuthorizationPayload(payload), collection };
}

export async function startCollectionImport(userId: string, exported: unknown) {
	const verified = await verifyPortableCollectionImport(exported);
	if (!verified.authorization || !verified.authorization.codeChallengeMethods.includes("S256")) {
		throw Object.assign(new Error("Cet émetteur ne prend pas en charge l’autorisation live requise par WikiCard"), { statusCode: 409 });
	}
	const issuerOrigin = new URL(verified.issuer).origin;
	for (const endpoint of [verified.authorization.tokenEndpoint, verified.authorization.collectionEndpoint]) {
		if (new URL(endpoint).origin !== issuerOrigin) {
			throw Object.assign(new Error("Les endpoints serveur de l’émetteur doivent rester sur son origine approuvée"), { statusCode: 422 });
		}
	}
	if (new URL(verified.issuer).protocol === "https:" && new URL(verified.authorization.authorizationEndpoint).protocol !== "https:") {
		throw Object.assign(new Error("L’endpoint d’autorisation doit utiliser HTTPS"), { statusCode: 422 });
	}
	const verifier = secureToken(48);
	const state = secureToken(32);
	const stored: StoredImportState = {
		userId,
		issuer: normalizeUrl(verified.issuer),
		subjectId: verified.subjectId,
		destinationAccount: `${localIssuer()}:user:${userId}`,
		originalExportHash: verified.payloadHash,
		codeVerifier: verifier,
		tokenEndpoint: verified.authorization.tokenEndpoint,
		collectionEndpoint: verified.authorization.collectionEndpoint,
	};
	await redis.set(importStateKey(state), JSON.stringify(stored), "EX", IMPORT_STATE_TTL_SECONDS, "NX");

	const authorizationUrl = new URL(verified.authorization.authorizationEndpoint);
	authorizationUrl.searchParams.set("client_id", localIssuer());
	authorizationUrl.searchParams.set("redirect_uri", `${localIssuer()}/collection-transfer/callback`);
	authorizationUrl.searchParams.set("response_type", "code");
	authorizationUrl.searchParams.set("scope", "collection:read");
	authorizationUrl.searchParams.set("state", state);
	authorizationUrl.searchParams.set("code_challenge", pkceChallenge(verifier));
	authorizationUrl.searchParams.set("code_challenge_method", "S256");
	authorizationUrl.searchParams.set("subject_id", verified.subjectId);
	authorizationUrl.searchParams.set("destination_account", `${localIssuer()}:user:${userId}`);
	authorizationUrl.searchParams.set("export_hash", verified.payloadHash);

	return {
		status: "AUTHORIZATION_REQUIRED" as const,
		issuer: verified.issuer,
		issuerName: verified.issuerName,
		subjectUsername: verified.subjectUsername,
		cardCount: verified.cardCount,
		authorizationUrl: authorizationUrl.toString(),
		expiresIn: IMPORT_STATE_TTL_SECONDS,
	};
}

async function fetchIssuerPublicKey(issuer: string, proofKeyId: string): Promise<PublicJwk> {
	const response = await fetch(`${normalizeUrl(issuer)}/.well-known/wikicard-issuer.json`, {
		headers: { accept: "application/json" },
		redirect: "error",
		signal: AbortSignal.timeout(5_000),
	});
	if (!response.ok) throw Object.assign(new Error("Impossible de relire la clé publique de l’émetteur"), { statusCode: 502 });
	const parsed = issuerKeyDocumentSchema.safeParse(await readJsonLimited(response, 65_536));
	if (!parsed.success || normalizeUrl(parsed.data.issuer) !== normalizeUrl(issuer)) {
		throw Object.assign(new Error("Document d’émetteur invalide"), { statusCode: 422 });
	}
	const key = parsed.data.keys.find((candidate) => candidate.id === proofKeyId);
	if (!key) throw Object.assign(new Error("Clé de signature de l’autorisation introuvable"), { statusCode: 422 });
	return { kty: "OKP", crv: "Ed25519", x: key.x };
}

export async function completeCollectionImport(code: string, state: string) {
	const raw = await redis.getdel(importStateKey(state));
	if (!raw) throw Object.assign(new Error("Session d’import invalide ou expirée"), { statusCode: 400 });
	const stored = JSON.parse(raw) as StoredImportState;

	const tokenResponse = await fetch(stored.tokenEndpoint, {
		method: "POST",
		headers: { "content-type": "application/json", accept: "application/json" },
		redirect: "error",
		signal: AbortSignal.timeout(7_000),
		body: JSON.stringify({
			grant_type: "authorization_code",
			code,
			client_id: localIssuer(),
			redirect_uri: `${localIssuer()}/collection-transfer/callback`,
			code_verifier: stored.codeVerifier,
		}),
	});
	if (!tokenResponse.ok) throw Object.assign(new Error("L’émetteur a refusé l’échange du code d’autorisation"), { statusCode: 502 });
	const token = tokenResponseSchema.parse(await readJsonLimited(tokenResponse, 65_536));

	const liveResponse = await fetch(stored.collectionEndpoint, {
		headers: { authorization: `Bearer ${token.access_token}`, accept: "application/json" },
		redirect: "error",
		signal: AbortSignal.timeout(10_000),
	});
	if (!liveResponse.ok) throw Object.assign(new Error("Impossible de récupérer la collection actuelle auprès de l’émetteur"), { statusCode: 502 });
	const live = liveTransferResponseSchema.parse(await readJsonLimited(liveResponse, 16 * 1024 * 1024));

	const verifiedLive = await verifyPortableCollectionImport(live.collection);
	if (normalizeUrl(verifiedLive.issuer) !== stored.issuer || verifiedLive.subjectId !== stored.subjectId) {
		throw Object.assign(new Error("La collection live ne correspond pas à la collection initialement importée"), { statusCode: 422 });
	}

	const authorizationProof = authorizationEnvelopeSchema.parse(live.authorization);
	const jwk = await fetchIssuerPublicKey(stored.issuer, authorizationProof.proof.keyId);
	const authorization = verifyAuthorizationEnvelope(authorizationProof, jwk);
	if (!authorization) throw Object.assign(new Error("Autorisation d’import invalide"), { statusCode: 422 });

	const now = Date.now();
	const liveIssuedAt = Date.parse(verifiedLive.issuedAt);
	if (!Number.isFinite(liveIssuedAt) || now - liveIssuedAt > LIVE_COLLECTION_MAX_AGE_MS) {
		throw Object.assign(new Error("La collection renvoyée par l’émetteur n’est pas assez récente"), { statusCode: 422 });
	}
	if (
		normalizeUrl(authorization.payload.issuer) !== stored.issuer ||
		normalizeUrl(authorization.payload.audience) !== localIssuer() ||
		authorization.payload.subjectId !== stored.subjectId ||
		authorization.payload.destinationAccount !== stored.destinationAccount ||
		authorization.payload.requestedExportHash !== stored.originalExportHash ||
		authorization.payload.liveCollectionHash !== (live.collection as SignedCollectionExport).proof.payloadHash ||
		Date.parse(authorization.payload.expiresAt) <= now ||
		Date.parse(authorization.payload.issuedAt) > now + 5 * 60_000
	) {
		throw Object.assign(new Error("L’autorisation d’import ne correspond pas à cette session"), { statusCode: 422 });
	}

	const link = await prisma.externalCollectionLink.upsert({
		where: { userId_issuer_subjectId: { userId: stored.userId, issuer: stored.issuer, subjectId: stored.subjectId } },
		update: {
			subjectUsername: verifiedLive.subjectUsername,
			lastVerifiedAt: new Date(),
			sourceIssuedAt: new Date(verifiedLive.issuedAt),
			liveCollectionHash: authorization.payload.liveCollectionHash,
			cardCount: verifiedLive.cardCount,
		},
		create: {
			userId: stored.userId,
			issuer: stored.issuer,
			subjectId: stored.subjectId,
			subjectUsername: verifiedLive.subjectUsername,
			lastVerifiedAt: new Date(),
			sourceIssuedAt: new Date(verifiedLive.issuedAt),
			liveCollectionHash: authorization.payload.liveCollectionHash,
			cardCount: verifiedLive.cardCount,
		},
	});

	return link;
}

export async function listExternalCollectionLinks(userId: string) {
	return prisma.externalCollectionLink.findMany({
		where: { userId },
		orderBy: { updatedAt: "desc" },
		select: {
			id: true,
			issuer: true,
			subjectId: true,
			subjectUsername: true,
			lastVerifiedAt: true,
			sourceIssuedAt: true,
			cardCount: true,
		},
	});
}

export async function unlinkExternalCollection(userId: string, id: string) {
	const result = await prisma.externalCollectionLink.deleteMany({ where: { id, userId } });
	if (result.count !== 1) throw Object.assign(new Error("Collection liée introuvable"), { statusCode: 404 });
	return { ok: true };
}

export const COLLECTION_TRANSFER_PROTOCOL = {
	id: AUTH_PROTOCOL,
	authorizationFormat: AUTHORIZATION_FORMAT,
	authorizationVersion: AUTHORIZATION_VERSION,
};
