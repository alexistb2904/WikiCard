# Procedural Quests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace fixed quests with a balanced code-owned catalogue and remove quest administration.

**Architecture:** A deterministic catalogue module is upserted from the seed. The quest service records market events and synchronizes a fixed Basic starter set; the admin API and UI no longer expose quest management.

**Tech Stack:** TypeScript, Prisma 7/PostgreSQL, Fastify, React, Node test runner.

**Spec:** `docs/superpowers/specs/2026-09-24-procedural-quests-design.md`

## Global Constraints

- Definitions are server-owned and absent from the admin console.
- Daily targets are 1 social/combat action or 2–5 cards/packs; weekly targets are 3–5 social/combat actions or 10–20 cards.
- Events and settlement must remain idempotent.
- The Basic achievement uses a persisted starter-set snapshot.
- Preserve unrelated working-tree changes.

## Review Focus

- Settlement retries must advance sale and purchase once; Task 3 tests this.
- Duplicate Basic instances must not count twice; Task 2 tests this.
- A catalogue expansion cannot alter the snapshot; Task 1 tests sorted persisted IDs.
- Already-complete collections must become claimable on `GET /quests`; Task 2 tests this.
- Quest admin routes must be 404; Task 4 tests this.

### Task 1: Add deterministic catalogue generation

**Files:**
- Create: `apps/api/src/services/quest-catalog.service.ts`
- Modify: `apps/api/prisma/seed.ts`
- Test: `apps/api/test/quest-catalog.test.ts`

**Produces:** `buildQuestCatalog({ starterBasicDefinitionIds }): QuestSeed[]` and `upsertQuestCatalog()`.

- [ ] Write this failing test:

```ts
test("buildQuestCatalog is stable and snapshots starter Basic IDs", () => {
  const quests = buildQuestCatalog({ starterBasicDefinitionIds: ["b", "a"] });
  assert.equal(new Set(quests.map((q) => q.key)).size, quests.length);
  assert.deepEqual(quests.find((q) => q.eventType === "COMPLETE_BASIC_STARTER_SET")?.metadata, { definitionIds: ["a", "b"] });
  assert.ok(quests.filter((q) => q.cadence === "DAILY").every((q) => q.target >= 1 && q.target <= 5));
});
```

- [ ] Run `pnpm --filter @wikicard/api test --test-name-pattern="buildQuestCatalog"`; expect a missing-module failure.
- [ ] Implement templates for `OPEN_PACK`, `OBTAIN_CARD`/`BASIC`, `BATTLE_WIN`, `LIST_CARD`, `SELL_CARD`, `BUY_CARD`, and `COMPLETE_BASIC_STARTER_SET`. Query active BASIC definition IDs once; store sorted IDs in achievement metadata; upsert by stable key.
- [ ] Run the focused test; expect PASS.
- [ ] Commit `feat: generate procedural quest catalogue` with the three scoped files.

### Task 2: Synchronize Basic collection progress

**Files:**
- Modify: `apps/api/src/services/quest.service.ts`
- Modify: `apps/api/src/services/pack.service.ts`
- Modify: `apps/api/src/routes/quest.routes.ts`
- Test: `apps/api/test/quest-catalog.test.ts`

**Consumes:** achievement metadata `{ definitionIds: string[] }`.

**Produces:** `synchronizeCollectionQuests(userId): Promise<string[]>`.

- [ ] Write failing tests that create two owned copies of definition A and one of B, then assert starter-set progress is 2 and `COMPLETED`; add an authenticated `GET /quests` test for a pre-existing completed collection.
- [ ] Run `pnpm --filter @wikicard/api test --test-name-pattern="starter Basic|pre-existing complete"`; expect failure because no synchronizer exists.
- [ ] Implement the synchronizer: read valid snapshot IDs, count the user's `CardInstance` rows with `distinct: ["cardDefinitionId"]`, and reuse the existing cadence/progress/completion-notification logic. Invoke it after pack card events and before `GET /quests` reads its response.
- [ ] Run the focused tests; expect PASS.
- [ ] Commit `feat: track starter Basic collection quests` with the four scoped files.

### Task 3: Emit market progress events

**Files:**
- Modify: `apps/api/src/services/market.service.ts`
- Test: `apps/api/test/quest-market.integration.test.ts`

**Consumes:** `recordGameEvent({ userId, eventType, idempotencyKey })`.

- [ ] Write this failing test:

```ts
test("listing and repeated settlement emit each market event once", async () => {
  const auction = await createAuction(listingInput);
  assert.equal(await eventCount(seller.id, "LIST_CARD"), 1);
  await makeAuctionOverdueWithWinner(auction.id, buyer.id);
  await settleAuction(auction.id);
  await settleAuction(auction.id);
  assert.equal(await eventCount(seller.id, "SELL_CARD"), 1);
  assert.equal(await eventCount(buyer.id, "BUY_CARD"), 1);
});
```

- [ ] Run `pnpm --filter @wikicard/api test --test-name-pattern="listing and repeated settlement"`; expect zero events.
- [ ] Emit `LIST_CARD` after a successful listing with key `auction-list:${auction.id}`. Emit `SELL_CARD` and `BUY_CARD` after a winning settlement with `auction-sale:${auction.id}` and `auction-buy:${auction.id}`. Keep these calls outside the transaction, matching pack events.
- [ ] Run the focused test; expect PASS.
- [ ] Commit `feat: record market quest events` with the two scoped files.

### Task 4: Remove quest administration controls

**Files:**
- Modify: `apps/api/src/routes/admin.routes.ts`
- Modify: `apps/web/src/pages/AdminPage.tsx`
- Test: `apps/api/test/admin-control.integration.test.ts`
- Test: `apps/web/test/admin-page.test.ts`

- [ ] Write API tests asserting authenticated `GET /admin/quests` and `PATCH /admin/quests/<uuid>` return 404. Write a source test asserting `AdminPage.tsx` has neither `["quests", "Quêtes"` nor `/admin/quests`.
- [ ] Run `pnpm --filter @wikicard/api test --test-name-pattern="quest administration" && pnpm --filter @wikicard/web test --test-name-pattern="editable quest"`; expect failure.
- [ ] Delete only quest list/update routes; remove the `quests` `Section`, nav item, endpoint mapping, render branch and unused icon. Retain `questProgress` in the user inspector as read-only history.
- [ ] Run the focused tests; expect PASS.
- [ ] Commit `feat: remove quest administration controls` with the four scoped files.

### Task 5: Verify the integrated feature

**Files:** no production changes expected.

- [ ] Run `pnpm db:generate && pnpm typecheck`; expect exit 0.
- [ ] Run `pnpm test`; expect shared, API and web suites to pass.
- [ ] Run `git diff --check HEAD~4..HEAD && git status --short`; expect no whitespace errors and only pre-existing unrelated modifications outside the feature commits.
- [ ] Record command outputs in the implementation ledger before completion.
