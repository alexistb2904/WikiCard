import {
	issuerDocumentSchema,
	normalizeIssuer,
	type IssuerDocument,
	type PublicEd25519Jwk,
} from "@wikicard/portable-collection-core";
import type { FetchLike } from "./types.js";

export async function fetchIssuerDocument(
	issuer: string,
	fetcher: FetchLike = fetch,
	timeoutMs = 5_000
): Promise<IssuerDocument> {
	const normalized = normalizeIssuer(issuer);
	const response = await fetcher(`${normalized}/.well-known/wikicard-issuer.json`, {
		headers: { accept: "application/json" },
		redirect: "error",
		signal: AbortSignal.timeout(timeoutMs),
	});
	if (!response.ok) throw new Error(`Issuer discovery failed with HTTP ${response.status}`);

	const body = await response.text();
	if (body.length > 65_536) throw new Error("Issuer discovery document exceeds 64 KiB");

	const parsed = issuerDocumentSchema.parse(JSON.parse(body)) as IssuerDocument;
	if (normalizeIssuer(parsed.issuer) !== normalized) throw new Error("Issuer discovery identity mismatch");
	return parsed;
}

export function findIssuerSigningKey(document: IssuerDocument, keyId: string): PublicEd25519Jwk {
	const key = document.keys.find((candidate) => candidate.id === keyId);
	if (!key) throw new Error(`Signing key not found: ${keyId}`);
	return { kty: "OKP", crv: "Ed25519", x: key.x };
}

export function assertEndpointOnIssuerOrigin(endpoint: string, issuer: string): void {
	if (new URL(endpoint).origin !== new URL(issuer).origin) {
		throw new Error("Server-to-server endpoint must remain on the trusted issuer origin");
	}
}
