# WikiCard Portable Collection Export v1

> **Protocol source of truth:** https://github.com/alexistb2904/portable-collection-protocol
>
> The files in this directory document WikiCard's adapter and deployment choices. The standalone repository defines the normative wire format, security model and conformance requirements.

This document specifies the portable signed collection format exported by WikiCard. The format is designed so that another website, game or trading application can import a WikiCard collection without trusting data that the user can edit locally.

The export is intentionally blockchain-independent. Ownership is attested by the issuing service at the time of export. A future blockchain or federated ownership provider can use the same core identifiers without changing the consumer-facing format.

## Security model

A SHA-256 hash alone is not sufficient. Anyone who edits a JSON file can recompute a hash.

WikiCard therefore signs the canonical payload with an **Ed25519 private key** held only by the issuer. Consumers fetch the corresponding public key from the issuer and verify the signature.

The security properties are:

- changing any signed field invalidates the signature;
- adding or removing a card invalidates the signature;
- changing a card rarity, statistics, serial number, subject or issuer invalidates the signature;
- the private signing key never appears in the export;
- a consumer can identify the exact issuer that signed the collection;
- a malicious site can create its own issuer and its own valid signatures, so consumers MUST maintain a trust policy for issuers they accept.

For example, if an application trusts WikiCard, it should explicitly trust the configured WikiCard issuer URI. It must not accept every issuer simply because its signature is mathematically valid.

## Discovery

Given:

```json
"issuer": {
  "id": "https://cards.example/api",
  "name": "WikiCard"
}
```

the consumer fetches:

```text
https://cards.example/api/.well-known/wikicard-issuer.json
```

The issuer document exposes the Ed25519 public key and the JSON schema URL.

WikiCard also serves:

```text
<issuer>/.well-known/wikicard-collection-schema.json
```

The issuer URI is part of the signed payload. Do not use an arbitrary key URL supplied by the user.

## Verification algorithm

1. Parse the JSON.
2. Require `payload.format === "org.wikicard.collection"`.
3. Require a supported `payload.version`.
4. Read the signed `payload.issuer.id`.
5. Check that the issuer is trusted by your application.
6. Fetch `<issuer>/.well-known/wikicard-issuer.json` over HTTPS.
7. Find the public key whose `id` equals `proof.keyId`.
8. Require Ed25519 and `WIKICARD-C14N-JSON-1`.
9. Canonicalize `payload` using the algorithm below.
10. Prefix the bytes with `WikiCard Collection Export v1\n`.
11. SHA-256 those exact bytes and compare the base64url digest with `proof.payloadHash`.
12. Verify `proof.signature` as an Ed25519 signature over those same bytes.
13. Optionally apply freshness rules to `payload.issuedAt`.
14. Only after all checks pass should the collection be trusted.

An export is a signed **snapshot**. It proves that the issuer reported this ownership at `issuedAt`. It does not prove that ownership is still current forever. Applications that require live ownership should ask the issuer for a fresh export or use a future live verification API.

## Canonical JSON: WIKICARD-C14N-JSON-1

The signature does not cover pretty-printing or whitespace. It covers a deterministic representation of `payload`.

Rules:

- UTF-8 encoding;
- object keys sorted lexicographically by JavaScript/Unicode UTF-16 code unit order;
- no whitespace between tokens;
- strings encoded exactly as JSON strings;
- finite JSON numbers encoded with `JSON.stringify`;
- arrays keep their original order;
- `null`, booleans, objects and arrays use normal JSON literals;
- `undefined`, functions, symbols, bigint values and non-finite numbers are forbidden.

The signed bytes are:

```text
WikiCard Collection Export v1\n
<canonical payload JSON, immediately after the newline>
```

The newline is part of the signature input.

## Top-level object

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `payload` | object | yes | All portable collection data covered by the signature. |
| `proof` | object | yes | Signature metadata and Ed25519 signature. |

## payload

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `format` | string | yes | Fixed value `org.wikicard.collection`. |
| `version` | string | yes | Format version. v1 uses `1.0.0`. |
| `exportId` | UUID string | yes | Unique identifier for this export event. It prevents two snapshots from being confused as the same object. |
| `issuer` | object | yes | Authority that attests the collection. |
| `subject` | object | yes | Account whose collection was exported. |
| `issuedAt` | RFC 3339 date-time | yes | Time at which this ownership snapshot was signed. |
| `collection` | object | yes | Ordered list of owned card instances. |

## payload.issuer

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `id` | URI | yes | Stable issuer identifier and public-key discovery base. This value is signed. |
| `name` | string | yes | Human-readable issuer name. Never use the name alone as a trust decision. |

## payload.subject

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `id` | string | yes | Issuer-scoped stable user identifier. |
| `username` | string | yes | Username snapshot for display. It is not the ownership key by itself. |

## payload.collection

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `count` | integer | yes | Number of exported card instances. Must equal `cards.length`. |
| `cards` | array | yes | Every non-recycled card instance owned by the subject at export time. |

## card instance

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `id` | string | yes | Globally usable instance identifier. v1 uses `urn:uuid:<instanceId>`. |
| `instanceId` | UUID string | yes | Issuer's immutable internal identifier for this physical/logical card copy. |
| `serialNumber` | decimal string | yes | WikiCard serial number. It is a string to avoid 64-bit integer loss in JavaScript consumers. |
| `mintedAt` | RFC 3339 date-time | yes | Time the card instance was created by the issuer. |
| `definition` | object | yes | Cross-application identity and source metadata for the represented concept. |
| `extensions` | object | yes | Namespaced issuer/game-specific properties. Consumers must ignore unknown namespaces. |

## card.definition

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `id` | UUID string | yes | WikiCard definition identifier. It is issuer-specific. |
| `canonicalId` | string | yes | Preferred cross-site identity. Usually `wikidata:Q...`. If no QID exists, v1 falls back to `wikipedia:<language>:<pageId>`. |
| `wikidataId` | string or null | yes | Wikidata QID when known. This is the preferred language-independent identity. |
| `source` | object | yes | Source article identity. |
| `presentation` | object | yes | Signed display snapshot. Importers may replace it with their own localized metadata using `wikidataId`. |

## card.definition.source

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `provider` | string | yes | Fixed to `wikipedia` in v1. |
| `language` | string | yes | Wikipedia language inferred from the article host, for example `fr` or `en`. |
| `pageId` | decimal string | yes | Wikipedia page ID. Stored as a string for integer portability. |
| `url` | URI | yes | Source article URL at export time. |

## card.definition.presentation

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `title` | string | yes | Source title at export time. |
| `description` | string or null | yes | Short description snapshot. |
| `imageUrl` | string or null | yes | Image snapshot URL. The image itself is not embedded or cryptographically pinned by v1. Consumers remain responsible for source licensing and attribution. |

## card.extensions

Extensions are namespaced so another game can use the same portable collection without being forced to use WikiCard battle rules.

WikiCard exports its own gameplay metadata under `org.wikicard.game.v1`, but this namespace is not required for third-party issuers. Other applications should use their own stable namespace and consumers must ignore namespaces they do not understand.

### org.wikicard.game.v1

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `rarity` | string | yes | WikiCard rarity at export time. |
| `rarityVersion` | string | yes | Version of the rarity calculation/rules. |
| `attack` | integer | yes | WikiCard attack stat. |
| `defense` | integer | yes | WikiCard defense stat. |
| `power` | integer | yes | WikiCard power stat. |
| `statsVersion` | string | yes | Version of the stat-generation rules. |

A third-party game is encouraged to use `definition.canonicalId` as the collectible identity and compute its own gameplay properties instead of depending on WikiCard's extension.

## proof

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `type` | string | yes | Fixed to `Ed25519Signature`. |
| `algorithm` | string | yes | Fixed to `Ed25519`. |
| `canonicalization` | string | yes | Fixed to `WIKICARD-C14N-JSON-1`. |
| `keyId` | string | yes | SHA-256-derived identifier of the Ed25519 public JWK used to sign this export. |
| `payloadHash` | base64url string | yes | SHA-256 digest of the exact signature input. Useful for integrity diagnostics; the Ed25519 signature is the actual authenticity proof. |
| `signature` | base64url string | yes | Ed25519 signature over the canonical payload with the v1 context prefix. |

## Issuer trust and fake sites

Cryptography can prove which key signed a file. It cannot decide whether a site should be trusted to issue valuable cards.

A consumer therefore needs an issuer policy. Typical examples:

- only accept the official WikiCard issuer;
- accept a fixed allowlist of partner issuers;
- accept multiple issuers but keep their economies separate;
- display untrusted collections without allowing them in ranked gameplay or trading.

Never treat “valid signature” as “trusted economy”.

## Revocation and freshness

A signed export cannot be silently rewritten after issuance. This is intentional.

If a card is later traded, recycled, revoked or removed, an old export remains a valid historical statement. It should not be treated as permanent proof of current ownership.

For ownership-sensitive import, consumers must not rely on the snapshot alone. WikiCard implements the companion `WIKICARD-AUTH-CODE-1` live authorization flow described in `AUTHORIZATION.md`, which re-authenticates the source user and returns a fresh signed collection before a destination link is accepted.

## Key rotation

The public key identifier is derived from the public JWK. Rotating the signing key therefore creates a new `keyId`.

An issuer that wants historical exports to remain verifiable must continue publishing old public keys in its issuer document until those exports are no longer accepted by policy.

## Generating an Ed25519 signing key

The server expects a PKCS#8 DER private key encoded as standard base64 in `COLLECTION_EXPORT_PRIVATE_KEY_BASE64`.

Example:

```bash
node -e "const {generateKeyPairSync}=require('node:crypto');const {privateKey}=generateKeyPairSync('ed25519');process.stdout.write(privateKey.export({format:'der',type:'pkcs8'}).toString('base64')+'\\n')"
```

Store this value as a secret. Never commit it.

Configure the externally reachable issuer base:

```env
COLLECTION_EXPORT_ISSUER=https://cards.example/api
COLLECTION_EXPORT_PRIVATE_KEY_BASE64=<secret>
```

## Compatibility rules for consumers

Consumers should:

- validate the JSON structure;
- verify issuer trust before importing;
- verify the Ed25519 signature;
- reject duplicate `instanceId` values;
- require `collection.count === collection.cards.length`;
- key cross-language content by `wikidataId` or `canonicalId`;
- keep `serialNumber` and Wikipedia `pageId` as strings;
- ignore unknown extension namespaces;
- never infer current ownership from an export older than the application's own freshness policy.

## Why Wikidata is the canonical identity

Titles are language-dependent and can change. Wikipedia page IDs are local to a wiki. Wikidata QIDs are therefore the preferred cross-site identifier in this format.

A French WikiCard export for a person can be imported by an English application, which can resolve the same QID and render its own localized title, description and media.


## Importing collections into WikiCard

WikiCard implements two separate stages:

1. **cryptographic file verification**;
2. **live source-account authorization**.

The signed JSON file is never sufficient by itself to establish current ownership.

The initial verification endpoint remains available for diagnostics:

```text
POST /me/collection/import/verify
```

The user-facing import flow uses:

```text
POST /me/collection/import/start
```

It validates the export, verifies the trusted issuer and then starts the `WIKICARD-AUTH-CODE-1` authorization-code flow.

### Threats this prevents

**Stolen export file** — the importer is redirected to the source issuer and must authenticate as the signed `subject.id`. Logging in as a different account is rejected.

**Old backup** — after authorization, WikiCard ignores the old snapshot as proof of current ownership and requests a new signed live collection from the source issuer.

**Replay** — authorization codes, access tokens and import state are random, short-lived and consumed with Redis `GETDEL`. They cannot be reused.

**Authorization sent to another account or application** — the signed authorization contains the destination issuer in `audience`, the original export hash and the fresh live collection hash.

**Malicious issuer** — the issuer must already be in `COLLECTION_IMPORT_TRUSTED_ISSUERS`. Unknown issuers are rejected before any outbound request.

### Trust configuration

Trusted source issuers accepted by WikiCard:

```env
COLLECTION_IMPORT_TRUSTED_ISSUERS=https://partner.example/api
```

Trusted destination applications allowed to request a live WikiCard collection:

```env
COLLECTION_TRANSFER_TRUSTED_CLIENTS=https://partner.example/api
```

Both lists are empty by default. **No external site is trusted automatically.**

In production, trusted issuers and clients must use HTTPS. Server-to-server token and live collection endpoints must stay on the approved issuer origin.

### What is persisted

A successful live authorization creates or refreshes an `ExternalCollectionLink` containing only the verified relationship and summary metadata:

- destination WikiCard account;
- source issuer;
- source subject identifier and display username;
- last verified time;
- source snapshot time;
- current signed collection hash;
- current card count.

WikiCard does not blindly mint local cards from the uploaded file. The link is the secure foundation for later gameplay interoperability without turning backups into a duplication mechanism.

See `AUTHORIZATION.md` for the complete authorization protocol.

## Integration contact

If you want to add support for this collection-sharing protocol to another game, website or service, contact **alexistb2904 on Discord** or **wikicard@alexistb.com**.

A partner review should include the public issuer URL, signing-key handling, identity model, authorization endpoints, ownership semantics and card distribution rules. An issuer or client is never trusted automatically.
