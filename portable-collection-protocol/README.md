# WikiCard Portable Collection Protocol

A production-oriented protocol and reference toolkit for exporting a collectible-card collection from one service and verifying or linking it safely from another.

This directory is intentionally independent from the WikiCard application. It can be copied into another repository, published as packages, hosted as a standalone developer portal, or used only as a protocol specification.

## What problem does it solve?

A JSON backup is easy to copy. A hash can be recalculated after editing. A cryptographic signature proves who signed a snapshot, but it still does not prove that the person uploading the file owns the source account or still owns those cards today.

The protocol separates those concerns:

- **Portable export** — deterministic JSON + Ed25519 signature.
- **Issuer discovery** — public key and capabilities document.
- **Live authorization** — authorization-code + PKCE flow requiring the source account.
- **Fresh collection** — the issuer rebuilds current ownership after authorization.
- **Destination binding** — the signed authorization names the exact destination service and destination account.
- **Explicit trust** — unknown issuers and clients are rejected by default.

## Repository layout

```text
portable-collection-protocol/
├── docs/                    Developer portal and integration documentation
├── spec/                    Machine-readable schemas and OpenAPI
├── packages/
│   ├── core/                Node/TypeScript signing and verification
│   └── server/              Node authorization/import orchestration
├── AGENTS.md                Entry point for coding agents
├── python-sdk/              Python protocol SDK
├── docs/agents/             Detailed coding-agent guides
├── examples/
│   ├── fastify/             Fastify
│   ├── node-express/        Express
│   ├── node-nestjs/         NestJS
│   ├── python-fastapi/      FastAPI
│   ├── python-flask/        Flask
│   ├── python-django/       Django
│   └── browser-ui/          Framework-neutral consent/import UI
├── infra/                   Docker deployment examples
├── scripts/                 Maintenance guidance
└── .github/workflows/       CI template activated when extracted as its own repo
```

## Fastest path for an integrator

1. Read [Quick Start](./docs/quick-start.md).
2. Decide whether your service is an **issuer**, a **destination**, or both.
3. Follow [Integration Guide](./docs/integration-guide.md).
4. Use the TypeScript core package or implement the same wire rules from the schemas.
5. Add partner trust only after review.
6. Run the interoperability checklist before enabling production imports.

## Protocol identifiers

| Purpose | Identifier |
| --- | --- |
| Portable collection | `org.wikicard.collection` |
| Collection format version | `1.0.0` |
| Canonicalization | `WIKICARD-C14N-JSON-1` |
| Live authorization | `WIKICARD-AUTH-CODE-1` |
| Signed import authorization | `org.wikicard.collection-import-authorization` |

## Technology neutrality

The wire protocol is JSON + HTTPS + Ed25519. A partner does not need Node.js or TypeScript.

PHP, Python, Java, Go, Rust and .NET services can implement the protocol from:

- `spec/collection-export.schema.json`
- `spec/import-authorization.schema.json`
- `spec/openapi.yaml`
- `docs/protocol.md`

## Local development

Node/TypeScript:

```bash
cd portable-collection-protocol
pnpm install
pnpm build
pnpm test
pnpm docs:dev
```

Python:

```bash
python -m venv .venv
source .venv/bin/activate
pip install -e "./python-sdk[dev]"
pytest python-sdk/tests
```

See `docs/framework-examples.md` for Express, Fastify, NestJS, FastAPI, Flask and Django integration examples.

Generate an Ed25519 PKCS#8 key with Node.js:

```bash
node -e "const {generateKeyPairSync}=require('node:crypto');const {privateKey}=generateKeyPairSync('ed25519');console.log(privateKey.export({format:'der',type:'pkcs8'}).toString('base64'))"
```

Keep the output secret.

## Default trust posture

No external issuer or destination client is trusted automatically.

```env
PORTABLE_COLLECTION_TRUSTED_ISSUERS=
PORTABLE_COLLECTION_TRUSTED_CLIENTS=
```

## Integration assistance

- Discord: **alexistb2904**
- Email: **wikicard@alexistb.com**

A ready-to-use code-agent prompt is included in [AI Integration Prompt](./docs/ai-integration-prompt.md).
