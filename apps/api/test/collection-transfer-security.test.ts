import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomUUID } from "node:crypto";
import test from "node:test";
import { env } from "../src/lib/config.js";
import { prisma } from "../src/lib/prisma.js";
import {
	authorizeCollectionTransfer,
	consumeLiveCollectionTransfer,
	exchangeCollectionTransferCode,
	inspectCollectionTransferRequest,
} from "../src/services/collection-transfer.service.js";

const clientId = "https://partner.example/api";
const redirectUri = `${clientId}/collection-transfer/callback`;
const verifier = "a".repeat(64);
const challenge = createHash("sha256").update(verifier).digest("base64url");

function requestFor(userId: string) {
	return {
		client_id: clientId,
		redirect_uri: redirectUri,
		response_type: "code" as const,
		scope: "collection:read" as const,
		state: "s".repeat(48),
		code_challenge: challenge,
		code_challenge_method: "S256" as const,
		subject_id: `${env.COLLECTION_EXPORT_ISSUER}:user:${userId}`,
		destination_account: `${clientId}:user:destination-test`,
		export_hash: "A".repeat(43),
	};
}

test("collection authorization binds the request to the authenticated source account", async () => {
	const userId = randomUUID();
	const previousClients = [...env.COLLECTION_TRANSFER_TRUSTED_CLIENTS];
	env.COLLECTION_TRANSFER_TRUSTED_CLIENTS.splice(0, env.COLLECTION_TRANSFER_TRUSTED_CLIENTS.length, clientId);
	try {
		await assert.rejects(
			() => authorizeCollectionTransfer(randomUUID(), requestFor(userId)),
			/demande d’import ne correspond pas au compte WikiCard connecté/
		);
	} finally {
		env.COLLECTION_TRANSFER_TRUSTED_CLIENTS.splice(0, env.COLLECTION_TRANSFER_TRUSTED_CLIENTS.length, ...previousClients);
	}
});

test("collection authorization uses one-time PKCE-bound codes and one-time live tokens", async () => {
	const suffix = randomUUID().slice(0, 8);
	const user = await prisma.user.create({
		data: {
			email: `transfer-${suffix}@example.com`,
			username: `transfer_${suffix}`,
			passwordHash: "test-only",
		},
	});
	const previousClients = [...env.COLLECTION_TRANSFER_TRUSTED_CLIENTS];
	const previousKey = env.COLLECTION_EXPORT_PRIVATE_KEY_BASE64;
	const { privateKey } = generateKeyPairSync("ed25519");
	env.COLLECTION_TRANSFER_TRUSTED_CLIENTS.splice(0, env.COLLECTION_TRANSFER_TRUSTED_CLIENTS.length, clientId);
	env.COLLECTION_EXPORT_PRIVATE_KEY_BASE64 = privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
	try {
		const authorized = await authorizeCollectionTransfer(user.id, requestFor(user.id));
		const code = new URL(authorized.redirectUrl).searchParams.get("code");
		assert.ok(code);

		const token = await exchangeCollectionTransferCode({
			grant_type: "authorization_code",
			code,
			client_id: clientId,
			redirect_uri: redirectUri,
			code_verifier: verifier,
		});
		assert.equal(token.token_type, "Bearer");

		await assert.rejects(
			() => exchangeCollectionTransferCode({
				grant_type: "authorization_code",
				code,
				client_id: clientId,
				redirect_uri: redirectUri,
				code_verifier: verifier,
			}),
			/Code d’autorisation invalide ou expiré/
		);

		const live = await consumeLiveCollectionTransfer(token.access_token);
		assert.equal(live.collection.payload.subject.id, `${env.COLLECTION_EXPORT_ISSUER}:user:${user.id}`);
		assert.equal(live.authorization.payload.audience, clientId);
		assert.equal(live.authorization.payload.destinationAccount, `${clientId}:user:destination-test`);
		assert.equal(live.authorization.payload.requestedExportHash, "A".repeat(43));

		await assert.rejects(
			() => consumeLiveCollectionTransfer(token.access_token),
			/Jeton de collection invalide ou expiré/
		);
	} finally {
		env.COLLECTION_TRANSFER_TRUSTED_CLIENTS.splice(0, env.COLLECTION_TRANSFER_TRUSTED_CLIENTS.length, ...previousClients);
		env.COLLECTION_EXPORT_PRIVATE_KEY_BASE64 = previousKey;
		await prisma.user.delete({ where: { id: user.id } });
	}
});

test("PKCE mismatch consumes the short-lived authorization code", async () => {
	const userId = randomUUID();
	const previousClients = [...env.COLLECTION_TRANSFER_TRUSTED_CLIENTS];
	env.COLLECTION_TRANSFER_TRUSTED_CLIENTS.splice(0, env.COLLECTION_TRANSFER_TRUSTED_CLIENTS.length, clientId);
	try {
		const authorized = await authorizeCollectionTransfer(userId, requestFor(userId));
		const code = new URL(authorized.redirectUrl).searchParams.get("code");
		assert.ok(code);
		await assert.rejects(
			() => exchangeCollectionTransferCode({
				grant_type: "authorization_code",
				code,
				client_id: clientId,
				redirect_uri: redirectUri,
				code_verifier: "b".repeat(64),
			}),
			/Vérification PKCE invalide/
		);
		await assert.rejects(
			() => exchangeCollectionTransferCode({
				grant_type: "authorization_code",
				code,
				client_id: clientId,
				redirect_uri: redirectUri,
				code_verifier: verifier,
			}),
			/Code d’autorisation invalide ou expiré/
		);
	} finally {
		env.COLLECTION_TRANSFER_TRUSTED_CLIENTS.splice(0, env.COLLECTION_TRANSFER_TRUSTED_CLIENTS.length, ...previousClients);
	}
});


test("authorization preview matches the portable protocol response shape", () => {
	const userId = randomUUID();
	const previousClients = [...env.COLLECTION_TRANSFER_TRUSTED_CLIENTS];
	env.COLLECTION_TRANSFER_TRUSTED_CLIENTS.splice(0, env.COLLECTION_TRANSFER_TRUSTED_CLIENTS.length, clientId);
	try {
		const preview = inspectCollectionTransferRequest(userId, requestFor(userId));
		assert.equal(preview.clientId, clientId);
		assert.equal(preview.scope, "collection:read");
		assert.equal(preview.codeExpiresIn, 180);
		assert.equal("expiresIn" in preview, false);
	} finally {
		env.COLLECTION_TRANSFER_TRUSTED_CLIENTS.splice(0, env.COLLECTION_TRANSFER_TRUSTED_CLIENTS.length, ...previousClients);
	}
});

test("authorization requires the exact protocol callback URI", () => {
	const userId = randomUUID();
	const previousClients = [...env.COLLECTION_TRANSFER_TRUSTED_CLIENTS];
	env.COLLECTION_TRANSFER_TRUSTED_CLIENTS.splice(0, env.COLLECTION_TRANSFER_TRUSTED_CLIENTS.length, clientId);
	try {
		const request = requestFor(userId);
		assert.throws(
			() => inspectCollectionTransferRequest(userId, { ...request, redirect_uri: `${redirectUri}/` }),
			/URI de retour du client invalide/
		);
	} finally {
		env.COLLECTION_TRANSFER_TRUSTED_CLIENTS.splice(0, env.COLLECTION_TRANSFER_TRUSTED_CLIENTS.length, ...previousClients);
	}
});
