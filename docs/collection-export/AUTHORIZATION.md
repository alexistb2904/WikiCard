# WikiCard Collection Authorization Protocol

> **Protocol source of truth:** https://github.com/alexistb2904/portable-collection-protocol
>
> The files in this directory document WikiCard's adapter and deployment choices. The standalone repository defines the normative wire format, security model and conformance requirements.

`WIKICARD-AUTH-CODE-1` is the live authorization layer used with the portable signed collection export.

The export file is a signed snapshot. It is useful for interoperability and discovery, but it is never sufficient to prove that the person uploading the file still controls the source account or still owns the cards.

## Goals

- prove that the importer can authenticate as the signed source `subject.id`;
- reject stolen export files;
- make stale backups harmless for current-ownership decisions;
- bind authorization to one destination application;
- bind authorization to the exact uploaded export hash;
- issue only short-lived, one-time credentials;
- retrieve a fresh signed collection after authorization;
- require explicit trust on both source and destination sides.

## Discovery

The issuer document at:

```text
<issuer>/.well-known/wikicard-issuer.json
```

advertises:

```json
{
  "authorization": {
    "protocol": "WIKICARD-AUTH-CODE-1",
    "authorizationEndpoint": "https://cards.example/collection/authorize",
    "tokenEndpoint": "https://cards.example/api/collection-transfer/token",
    "collectionEndpoint": "https://cards.example/api/collection-transfer/current",
    "codeChallengeMethods": ["S256"]
  }
}
```

The token and collection endpoints must remain on the approved issuer origin. Production deployments require HTTPS.

## End-to-end flow

```text
User                 Destination               Source issuer
 |                       |                          |
 | upload signed export  |                          |
 |---------------------->|                          |
 |                       | verify signature/trust   |
 |                       |------------------------->| public key discovery
 |                       |<-------------------------|
 |                       | create state + PKCE      |
 |<----------------------| authorization redirect   |
 |------------------------------------------------->|
 |                       |                          | authenticate source user
 |                       |                          | check subject.id
 |                       |                          | user consents
 |<-------------------------------------------------| one-time code + state
 |---------------------->| callback                 |
 |                       | exchange code + verifier |
 |                       |------------------------->|
 |                       |<-------------------------| one-time access token
 |                       | request live collection  |
 |                       |------------------------->|
 |                       |<-------------------------| signed live collection
 |                       |                          | + signed authorization
 |                       | verify all bindings      |
 |                       | persist verified link    |
 |<----------------------| success                  |
```

## Authorization request

The destination redirects the browser to `authorizationEndpoint` with:

| Parameter | Meaning |
| --- | --- |
| `client_id` | Destination issuer URI. |
| `redirect_uri` | Exact `<client_id>/collection-transfer/callback`. |
| `response_type` | `code`. |
| `scope` | `collection:read`. |
| `state` | Random anti-CSRF/import-session token. |
| `code_challenge` | PKCE SHA-256 challenge. |
| `code_challenge_method` | `S256`. |
| `subject_id` | Source subject from the signed export. |
| `destination_account` | Opaque destination account identifier namespaced under `client_id`. |
| `export_hash` | Signed export `proof.payloadHash`. |

The source must reject the request unless:

- `client_id` is explicitly trusted;
- the redirect URI is exact;
- the currently authenticated source account corresponds to `subject_id`;
- the request uses the supported scope and PKCE method.

## Authorization code

WikiCard stores authorization codes in Redis for 180 seconds. The code is random and only its SHA-256 hash is used as the Redis key.

The code is consumed with `GETDEL`, making it single-use even with concurrent requests.

## Token exchange

```http
POST /collection-transfer/token
Content-Type: application/json

{
  "grant_type": "authorization_code",
  "code": "...",
  "client_id": "https://destination.example/api",
  "redirect_uri": "https://destination.example/api/collection-transfer/callback",
  "code_verifier": "..."
}
```

The source verifies the stored client, redirect URI and PKCE verifier. A one-time bearer token is then issued for 300 seconds.

## Live collection response

The destination calls:

```http
GET /collection-transfer/current
Authorization: Bearer <token>
```

The bearer token is also consumed with `GETDEL`.

The response contains:

```json
{
  "authorization": {
    "payload": {
      "format": "org.wikicard.collection-import-authorization",
      "version": "1.0.0",
      "authorizationId": "uuid",
      "issuer": "https://source.example/api",
      "subjectId": "https://source.example/api:user:...",
      "audience": "https://destination.example/api",
      "destinationAccount": "https://destination.example/api:user:...",
      "requestedExportHash": "...",
      "liveCollectionHash": "...",
      "issuedAt": "...",
      "expiresAt": "..."
    },
    "proof": {
      "type": "Ed25519Signature",
      "algorithm": "Ed25519",
      "canonicalization": "WIKICARD-C14N-JSON-1",
      "keyId": "...",
      "payloadHash": "...",
      "signature": "..."
    }
  },
  "collection": {
    "payload": "<fresh portable collection payload>",
    "proof": "<fresh Ed25519 proof>"
  }
}
```

The authorization signature uses the context prefix:

```text
WikiCard Collection Import Authorization v1\n
```

followed immediately by canonicalized authorization payload JSON.

## Destination verification

The destination must verify all of the following before persisting a link:

1. source issuer is trusted;
2. uploaded export signature is valid;
3. live collection signature is valid;
4. live collection issuer and subject match the uploaded export;
5. authorization signature is valid under the issuer key;
6. `audience` equals the destination issuer;
7. `destinationAccount` equals the exact destination account that started the import;
8. `requestedExportHash` equals the uploaded export hash;
9. `liveCollectionHash` equals the fresh collection hash;
10. authorization is not expired;
11. import `state` was created locally and is consumed once.

## Why a stolen file fails

A stolen file contains a valid signature, but its `subject.id` belongs to the victim. The source authorization endpoint checks the authenticated source account against that `subject.id`. The attacker cannot complete the flow without access to the victim's source account.

## Why an old backup fails

The old file is only used to bind the request. After authentication, the source generates a new signed export from the current database state. Cards sold, recycled or otherwise removed after the backup are therefore absent from the live collection.

## Replay resistance

- import `state`: 10 minutes, single-use;
- authorization code: 3 minutes, single-use;
- bearer token: 5 minutes, single-use;
- signed import authorization: 5 minutes;
- PKCE S256 binds the code to the destination that initiated the flow.

## Trust policy

WikiCard separates issuer trust from cryptographic validity.

Accepted source issuers:

```env
COLLECTION_IMPORT_TRUSTED_ISSUERS=https://partner.example/api
```

Destinations allowed to read a live WikiCard collection:

```env
COLLECTION_TRANSFER_TRUSTED_CLIENTS=https://partner.example/api
```

Both are empty by default.

## Persistence

Successful authorization creates or refreshes an `ExternalCollectionLink`. The uploaded export itself is not used to mint local card instances.

This distinction is intentional: portability establishes a verified relationship to an external authoritative collection without duplicating ownership from a copyable backup file.

## Partner onboarding

For protocol integration or partner review, contact **alexistb2904 on Discord** or **wikicard@alexistb.com**.
