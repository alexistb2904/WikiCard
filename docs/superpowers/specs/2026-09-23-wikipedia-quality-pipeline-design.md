# Wikipedia Quality Pipeline Design

**Date:** 2026-09-23  
**Status:** Approved for implementation  
**Scope:** French Wikipedia catalogue scan, hydration eligibility, legacy cleanup, admin visibility, pack safety.

## Goal

Only turn useful French Wikipedia articles into playable WikiCard definitions. Pages without meaningful encyclopedic text, without a usable image, or representing disambiguation/placeholder content must never enter the active card pool.

## Current failure mode

The current catalogue scan calls `list=allpages` and stores every non-redirect namespace-0 title immediately. Eligibility is only discovered later during hydration, but hydration currently creates a `CardDefinition` even when `extract` or `imageUrl` is null. Existing invalid definitions can therefore remain active and may be selected by pack opening.

## Architecture

### 1. One eligibility policy

Create `apps/api/src/services/wikipedia-eligibility.ts` containing the pure policy used by both catalogue scanning and hydration.

Public interface:

```ts
export type WikipediaRejectionReason =
  | "missing-page"
  | "disambiguation"
  | "empty-extract"
  | "article-too-short"
  | "missing-image"
  | "placeholder-image";

export interface WikipediaCandidate {
  pageid?: number;
  ns?: number;
  title?: string;
  extract?: string;
  length?: number;
  thumbnail?: { source?: string };
  original?: { source?: string };
  pageprops?: Record<string, unknown>;
}

export interface WikipediaEligibility {
  eligible: boolean;
  reason?: WikipediaRejectionReason;
  imageUrl?: string;
  extract?: string;
}

export function evaluateWikipediaEligibility(page: WikipediaCandidate): WikipediaEligibility;
```

Rules, in order:

1. page exists, page id is positive, title is non-empty and namespace is 0 when provided;
2. `pageprops.disambiguation` must be absent;
3. plain-text intro extract after trimming must contain at least 80 characters;
4. reported article length, when provided, must be at least 500 bytes;
5. a MediaWiki thumbnail or original image URL must exist and parse as `http:` or `https:`;
6. known placeholder/system artwork is rejected by case-insensitive filename/path tokens: `question_book`, `no_image`, `replace_this_image`, `wikimedia-logo`, `commons-logo`, `wiki_letter`, `disambig`.

The policy deliberately does not require a large pageview count. Obscure but real illustrated articles remain valid TCG content.

### 2. Filter during catalogue scan

Replace `list=allpages` with `generator=allpages` so the scan obtains candidate metadata in the same request:

- `generator=allpages`
- `gapnamespace=0`
- `gapfilterredir=nonredirects`
- `gaplimit=max`
- `prop=extracts|pageimages|info|pageprops`
- `exintro=1`, `explaintext=1`, `exchars=900`
- `piprop=thumbnail|original`, `pithumbsize=1200`
- `inprop=url`

`catalogPage()` returns accepted candidates plus rejection counters, preserving `gapcontinue`.

Accepted candidates are inserted with title, normalized title, URL, intro description/extract, image URL, article length, and a qualification marker in `rawMetadata`. Rejected candidates are not inserted.

### 3. Re-check before expensive hydration

`hydrate(title)` calls the existing detail endpoint, immediately applies `evaluateWikipediaEligibility()`, and only then performs pageviews, backlinks, Wikidata and revision-age requests.

For an ineligible page already present in PostgreSQL:

- update its current article metadata with the latest extract/image state;
- write `rawMetadata.eligibility = { eligible: false, reason }`;
- set any linked `CardDefinition.active = false`;
- return a structured skipped result instead of throwing, so background jobs do not poison the failed queue.

For a new ineligible title, return skipped without creating an article/card.

For an eligible page:

- persist the chosen image URL and trimmed extract;
- write `rawMetadata.eligibility = { eligible: true }`;
- reactivate an existing non-manually-hidden card only when it was disabled specifically by eligibility cleanup. To avoid conflating admin visibility and automatic eligibility in the current schema, this implementation will not automatically reactivate any existing inactive definition; an eligible hydration only keeps active definitions active and creates new definitions active.

### 4. Pack safety net

Pack selection must also require playable media at query time so legacy invalid rows cannot leak before a full rescan finishes.

Every card selection query will require:

- `active: true`
- linked article extract not null and not empty-equivalent by catalogue cleanup;
- either `imageOverrideUrl` is set or linked article `imageUrl` is set.

Because Prisma cannot express “override OR article image” in the existing indexed selection query without broadening the query shape, the implementation will use two indexed selection paths:
1. active cards with `imageOverrideUrl != null`;
2. active cards with `imageOverrideUrl == null` and `article.imageUrl != null`.

Availability counts must use the same predicate so configured rarity fallback remains correct.

### 5. Admin scan visibility

The Wikipedia catalogue job result exposes:

```ts
{
  scanned: number;
  imported: number;
  rejected: number;
  rejectionReasons: Record<WikipediaRejectionReason, number>;
  next: string | null;
}
```

The existing jobs UI should render result JSON clearly enough for admins to see whether pages were rejected for missing images/content. No new dashboard subsystem is required.

## Error handling

- Wikimedia network errors keep throwing and retry through BullMQ.
- Content rejection is a successful job outcome, not an operational failure.
- Invalid or malformed image URLs reject the candidate as `missing-image`.
- Empty/whitespace extracts reject before any expensive API fan-out.
- Existing data cleanup is idempotent.

## Testing

Create `apps/api/test/wikipedia-quality.test.ts` using Node test and mocked global `fetch`.

Required cases:

1. eligibility accepts a valid illustrated article;
2. rejects missing image;
3. rejects empty/too-short extract;
4. rejects disambiguation;
5. rejects known placeholder image;
6. `catalogPage()` returns only valid candidates and preserves continuation;
7. `hydrate()` rejects before pageviews/backlinks/Wikidata network calls;
8. legacy linked card becomes inactive when hydration discovers invalid content.

Extend pack integration coverage so a card without any effective image cannot be selected.

## Non-goals

- No image scraping outside Wikimedia.
- No AI image generation.
- No automatic human-content moderation or NSFW classifier.
- No schema migration solely for eligibility state in this pass.
