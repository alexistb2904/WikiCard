# Wikipedia Quality Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Wikipedia catalogue import only illustrated, meaningful encyclopedia pages and guarantee invalid legacy rows never enter packs.

**Architecture:** A pure eligibility policy is shared by scan and hydration. Catalogue requests fetch enough metadata to reject bad pages before insertion; hydration re-checks before expensive calls and disables legacy cards when content becomes invalid. Pack selection adds a defensive playable-media predicate.

**Tech Stack:** TypeScript, Fastify, Prisma 7/PostgreSQL, BullMQ, Node test, MediaWiki API.

**Spec:** `docs/superpowers/specs/2026-09-23-wikipedia-quality-pipeline-design.md`

## Global Constraints

- Namespace-0, non-redirect French Wikipedia content only.
- Reject disambiguation, extracts shorter than 80 chars, reported article length below 500 bytes, missing image, invalid image URL, known placeholder/system artwork.
- Content rejection is a successful skip, not a BullMQ failure.
- No image scraping outside Wikimedia and no new schema migration.
- Pack selection must exclude cards without an effective image.

## Review Focus

- MediaWiki pages object arrives in arbitrary key order: accepted/rejected counts must not depend on ordering.
- A valid image override must keep a legacy card pack-playable even if article.imageUrl is null.
- Existing invalid card cleanup must be idempotent across repeated hydrations.
- A rejected hydration must not call pageviews/backlinks/Wikidata endpoints.
- Catalogue continuation must preserve `apcontinue` exactly across the listing stage.

---

### Task 1: Pure eligibility policy + scan filtering

**Files:**
- Create: `apps/api/src/services/wikipedia-eligibility.ts`
- Create: `apps/api/test/wikipedia-quality.test.ts`
- Modify: `apps/api/src/services/wikipedia.service.ts`
- Modify: `apps/api/src/jobs/worker.ts`

**Interfaces:**
- Produces: `evaluateWikipediaEligibility(page): WikipediaEligibility`
- Produces: `WikipediaService.catalogPage(cursor?): { pages; rejected; rejectionReasons; next? }`

- [ ] **Step 1: Write failing tests**
  - valid illustrated page accepted;
  - missing image rejected;
  - short/blank extract rejected;
  - disambiguation rejected;
  - placeholder image rejected;
  - catalogue listing is enriched in bounded 20-page detail batches, filters invalid pages, and returns `apcontinue`.

- [ ] **Step 2: Run RED**
  - Run: `node --import tsx --test test/wikipedia-quality.test.ts` from `apps/api`
  - Expected: FAIL because eligibility module/filtering do not exist.

- [ ] **Step 3: Implement policy and bounded catalogue enrichment**
  - Add exact rejection union from the spec.
  - List titles through `list=allpages` and `apcontinue`.
  - Enrich listed page IDs in groups of 20 with Extracts/PageImages/Info/PageProps.
  - Map accepted pages to catalogue rows with extract/image/length/url.
  - Add rejection counters.

- [ ] **Step 4: Update worker insertion/result**
  - `createMany` stores accepted metadata only.
  - Job result returns `scanned/imported/rejected/rejectionReasons/next`.

- [ ] **Step 5: Run GREEN**
  - Run the same targeted test; expected all pass.

### Task 2: Hydration cleanup + pack safety

**Files:**
- Modify: `apps/api/src/services/wikipedia.service.ts`
- Modify: `apps/api/src/services/pack.service.ts`
- Modify: `apps/api/test/wikipedia-quality.test.ts`
- Modify: `apps/api/test/pack.integration.test.ts`

**Interfaces:**
- Consumes: `evaluateWikipediaEligibility`
- Produces: hydrate result union `{ status: "skipped"; reason } | CardDefinition`
- Produces: shared playable-card Prisma predicate helpers inside pack service.

- [ ] **Step 1: Add failing hydration tests**
  - rejected page makes no pageview/backlink/Wikidata calls;
  - legacy linked card becomes inactive;
  - image-only rejection preserves an explicit administrator image override;
  - repeated invalid hydration stays successful/idempotent.

- [ ] **Step 2: Add failing pack test**
  - seed valid cards plus active invalid no-image and short-article definitions;
  - image override remains eligible;
  - opening predicates exclude the invalid definitions.

- [ ] **Step 3: Run RED**
  - Target API tests; expect failures on current behavior.

- [ ] **Step 4: Implement hydrate preflight**
  - apply eligibility immediately after `details()`;
  - update legacy metadata + `active=false` for content failures or image failures without a usable admin override;
  - return structured skip;
  - persist eligibility marker when valid.

- [ ] **Step 5: Implement pack media predicate**
  - availability and random selection use the same effective-image, non-empty extract, and `articleLength >= 500` requirement.

- [ ] **Step 6: Run GREEN**
  - targeted Wikipedia and pack tests pass.

- [ ] **Step 7: Full API verification**
  - Run: `pnpm --filter @wikicard/api typecheck && pnpm --filter @wikicard/api test`
  - Expected: exit 0.
