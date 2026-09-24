# House Noir V2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace WikiCard’s generic rounded/grid-heavy interface with the House Noir V2 casino/collector visual system while preserving behavior, accessibility, responsiveness and the existing TCG opening experience.

**Architecture:** Keep all existing React flows and component contracts intact. Treat `casino.css` as the final visual compatibility layer, add only narrowly-scoped markup hooks when CSS alone cannot express the hierarchy, and encode non-negotiable theme rules in `casino-theme.test.ts`.

**Tech Stack:** React 19, Vite 8, TypeScript 5.9, Framer Motion 12, CSS, Node test runner.

**Spec:** `docs/superpowers/specs/2026-09-24-house-noir-v2-design.md`

## Global Constraints

- No purple or pink product accents.
- No graph-paper/checker/grid background on the page, opening scene, admin, or page sections.
- No repeated generic rounded rectangle container as the default grouping device.
- Avoid broad multi-stop gradients; gradients are reserved for localized material/rarity lighting.
- Preserve keyboard focus, `prefers-reduced-motion`, mobile/touch usability and existing game/API behavior.
- Do not add a styling dependency or a heavy visual runtime.

## Review Focus

- Legacy CSS leaking grid backgrounds underneath `casino.css`.
- Generic `.wc-panel` rules accidentally flattening modals or semantically-contained interactive regions.
- Mobile navigation/filters overflowing after shapes become more open.
- Reduced-motion users still receiving translate/shine animations.
- Dark-on-dark contrast becoming too weak after removing panel fills.

---

### Task 1: Lock the visual contract with failing tests

**Files:**
- Modify: `apps/web/test/casino-theme.test.ts`

**Interfaces:**
- Consumes: final theme import order from `apps/web/src/main.tsx`.
- Produces: regression assertions that constrain `apps/web/src/casino.css`.

- [ ] **Step 1: Extend the theme test with House Noir V2 constraints**

Add assertions that:
- `.wc-panel` in the final theme has `background: transparent`, `border: 0`, `border-radius: 0`, and `box-shadow: none`.
- `body` does not declare a tiled `background-size`.
- page-specific quest and leaderboard rows are open/separator-based rather than generic rounded cards.
- the theme defines a chamfer/ticket shape through `clip-path`.
- reduced-motion disables the new shine/route animations.

- [ ] **Step 2: Run the focused test and verify RED**

Run:
```bash
pnpm --filter @wikicard/web test
```

Expected: FAIL because the current final theme still styles `.wc-panel` as a filled rounded rectangle and repeated page rows as boxed cards.

- [ ] **Step 3: Commit only the failing contract**

Commit:
```bash
git add apps/web/test/casino-theme.test.ts
git commit -m "test(ui): define House Noir V2 surface contract"
```

### Task 2: Rebuild the global material system and navigation

**Files:**
- Modify: `apps/web/src/casino.css`
- Modify only if needed: `apps/web/src/components/AppShell.tsx`

**Interfaces:**
- Consumes: CSS contract from Task 1 and existing `.atlas-*`, `.wc-*`, `.page-header` classes.
- Produces: neutral shared panel primitive plus dealer-rail navigation and reusable casino material tokens.

- [ ] **Step 1: Make generic panels open by default**

Set `.wc-panel` to transparent/no border/no radius/no shadow. Reapply containment only to modal/popover/admin inspector and other semantic surfaces.

- [ ] **Step 2: Replace the global background**

Use a solid obsidian/bottle-green base, one fixed grain layer and at most one localized radial spotlight. Explicitly reset legacy tiled/grid backgrounds.

- [ ] **Step 3: Redesign the top navigation as a dealer rail**

Use a continuous dark strip with a narrow gold active marker, circular account/action chips, lighter hover motion and a non-mosaic Explorer surface.

- [ ] **Step 4: Redesign controls**

Primary CTA uses an ivory/gold ticket/chip silhouette with a subtle specular sweep. Secondary controls are open or line-based. Inputs use a simple bottom/inner edge rather than boxed dashboard styling.

- [ ] **Step 5: Run focused web tests**

Run:
```bash
pnpm --filter @wikicard/web test
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/casino.css apps/web/src/components/AppShell.tsx apps/web/test/casino-theme.test.ts
git commit -m "feat(ui): rebuild House Noir global material system"
```

### Task 3: Give each gameplay page a distinct composition

**Files:**
- Modify: `apps/web/src/casino.css`
- Modify only when CSS cannot express hierarchy:
  - `apps/web/src/pages/HomePage.tsx`
  - `apps/web/src/pages/CollectionPage.tsx`
  - `apps/web/src/pages/MarketPage.tsx`
  - `apps/web/src/pages/BattlePage.tsx`
  - `apps/web/src/pages/QuestsPage.tsx`
  - `apps/web/src/pages/GuildsPage.tsx`
  - `apps/web/src/pages/LeaderboardPage.tsx`

**Interfaces:**
- Consumes: global tokens and open-panel primitive from Task 2.
- Produces: page-specific visual identities without changing queries, mutations or routes.

- [ ] **Step 1: Home**

Turn the pack chamber into a felt/table spotlight composition. HUD becomes open counters separated by a rule; CTA gets restrained breathing/specular feedback.

- [ ] **Step 2: Collection**

Make the toolbar a binder-index rail. Remove visual wrapper boxes around owned cards and turn list view into a ledger.

- [ ] **Step 3: Market**

Render auction items like betting/auction slips: card art left, price/time/action aligned on an open horizontal axis, with clipped ticket edges rather than rounded cards.

- [ ] **Step 4: Battle**

Create a central arena axis, deck bench and match-sheet history without two repeated panel blocks.

- [ ] **Step 5: Quests, Guilds, Leaderboard**

Quests become mission ledger strips; guilds use crest-led club plaques with varied rhythm; leaderboard top three receive an offset sportsbook/podium composition and remaining rows remain open standings.

- [ ] **Step 6: Run web tests and typecheck**

Run:
```bash
pnpm --filter @wikicard/web test
pnpm --filter @wikicard/web typecheck
```

Expected: both PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/casino.css apps/web/src/pages
git commit -m "feat(ui): differentiate WikiCard gameplay surfaces"
```

### Task 4: Refine admin, legal/footer and motion without recreating the box wall

**Files:**
- Modify: `apps/web/src/casino.css`

**Interfaces:**
- Consumes: admin/legal class names already present in the app.
- Produces: dense readable operational layouts with fewer boxed KPI/list surfaces.

- [ ] **Step 1: Admin**

Turn KPI groups into an inline bookmaker/status board with rules; make lists open rows; preserve contained inspector/modal semantics.

- [ ] **Step 2: Legal/footer**

Keep legal pages editorial and footer lightweight; no dashboard cards.

- [ ] **Step 3: Motion**

Use route entrance, active-nav marker, hover shifts and one primary CTA shine. Disable non-essential animation under reduced motion.

- [ ] **Step 4: Responsive pass**

Explicitly review/override <= 860px, <= 720px and <= 430px behavior for nav, toolbar, market slips, battle arena, admin and footer.

- [ ] **Step 5: Run full verification**

Run:
```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Expected: all commands exit 0.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/casino.css
git commit -m "polish(ui): refine House Noir motion and responsive surfaces"
```

### Task 5: Final review and integration

**Files:**
- Review: full diff from branch base to HEAD.

**Interfaces:**
- Consumes: completed branch.
- Produces: review findings, fixes for Critical/Important issues, and a merge-ready branch.

- [ ] **Step 1: Review the branch against the spec**

Check all hard constraints, page identities, focus visibility, reduced motion, mobile breakpoints and accidental purple/pink/grid regressions.

- [ ] **Step 2: Fix Critical/Important findings with RED→GREEN tests where behavioral**

Use `apps/web/test/casino-theme.test.ts` for visual contract regressions and existing unit/integration tests for behavior.

- [ ] **Step 3: Run fresh final verification**

Run:
```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

Expected: exit 0 with no failing test.

- [ ] **Step 4: Squash merge into `main`**

Only after the final branch CI and post-merge CI are green.
