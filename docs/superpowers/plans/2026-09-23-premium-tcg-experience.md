# Premium TCG Experience Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the current WikiCard UI into a distinct premium collectible-game client with a clean, synchronized pack-opening flow.

**Architecture:** Opening behavior is separated into a tested pure state module while `PackOpening` owns motion choreography. Existing components are retained where possible, but page CSS is differentiated by gameplay surface and the home/opening pack share one physical visual identity.

**Tech Stack:** React 19, Vite 8, Framer Motion 12, Zustand, TypeScript, Node test, CSS.

**Spec:** `docs/superpowers/specs/2026-09-23-premium-tcg-experience-design.md`

## Global Constraints

- No new animation runtime, WebGL, remote decorative raster assets, fake near-miss, or monetization mechanics.
- Framer Motion only for motion choreography.
- Reduced-motion removes transform-heavy effects.
- Home pack and opening pack must share one visual identity.
- Next card image is preloaded while the current card is visible.

## Review Focus

- Rapid double input while a reveal transition is active must not skip a card.
- Zero-card/defensive opening payload must not crash the dialog.
- Keyboard Enter/Space and pointer clicks must execute the same advance path.
- Reduced-motion must still make every card visible and allow progression.
- Mobile opening layout must keep the pack and current card inside the viewport.

---

### Task 1: Deterministic opening state + tests

**Files:**
- Create: `apps/web/src/lib/opening-flow.ts`
- Create: `apps/web/test/opening-flow.test.ts`
- Modify: `apps/web/package.json`
- Modify: root `package.json`
- Modify: `apps/web/src/components/PackOpening.tsx`

**Interfaces:**
- Produces: `OpeningState`, `initialOpeningState`, `beginOpening`, `advanceOpening`, `completeGathering`, `revealClass`.

- [ ] **Step 1: Write failing tests**
  - begin selects index 0;
  - advance increments once;
  - final advance enters gathering;
  - complete gathering enters summary;
  - over-advance is idempotent;
  - rarity class mapping is deterministic;
  - zero-card begin returns summary-safe state.

- [ ] **Step 2: Run RED**
  - Run: `node --import tsx --test test/opening-flow.test.ts` from `apps/web`
  - Expected: FAIL because module does not exist.

- [ ] **Step 3: Implement minimal state module**
  - pure functions only; no timers.

- [ ] **Step 4: Run GREEN**
  - targeted test passes.

- [ ] **Step 5: Wire package scripts**
  - web `test` script uses Node 22 `--experimental-strip-types --test`;
  - root test includes web tests without adding a separate TS test runtime.

### Task 2: Rebuild reveal choreography

**Files:**
- Modify: `apps/web/src/components/PackOpening.tsx`
- Modify: `apps/web/src/components/PackVisual.tsx`
- Modify: `apps/web/src/pages/HomePage.tsx`
- Modify: `apps/web/src/stores/audio.ts`
- Modify: `apps/web/src/direction.css`

**Interfaces:**
- Consumes: opening-flow state functions.
- Produces: one shared `layoutId="active-pack"` visual and event-synchronous sound/reveal path.

- [ ] **Step 1: Replace local phase/index timers with state module**
  - correctness no longer depends on `setTimeout`.

- [ ] **Step 2: Add shared-layout pack transition**
  - home/opening `PackVisual` share layout id;
  - tearing reveals first card immediately.

- [ ] **Step 3: Use animation completion for unlock/gathering**
  - lock only during active reveal motion;
  - final reveal completion triggers summary gathering.

- [ ] **Step 4: Preload next image**
  - use browser `Image` only when next card has effective image.

- [ ] **Step 5: Align audio trigger helper**
  - tear and rarity tone start from same input handler as reveal state change.

- [ ] **Step 6: Verify**
  - web test, typecheck, build.

### Task 3: Distinct gameplay surfaces + card polish

**Files:**
- Modify: `apps/web/src/components/WikiCard.tsx`
- Modify: `apps/web/src/components/AppShell.tsx`
- Modify: `apps/web/src/direction.css`
- Modify only when necessary: collection/market/battle page components for semantic class hooks.

**Interfaces:**
- Keeps existing route/API contracts.
- Produces: page-specific visual compositions and rarity material classes.

- [ ] **Step 1: Card hierarchy**
  - descriptive image alt;
  - pointer-only restrained parallax;
  - rarity-specific physical finishes.

- [ ] **Step 2: Navigation polish**
  - four primary routes + Explorer;
  - faster controlled overlay transitions;
  - mobile dock retained.

- [ ] **Step 3: Differentiate page surfaces**
  - collection binder/tool rail;
  - market exchange surface;
  - battle arena axis;
  - quests/guild/leaderboard editorial modules.

- [ ] **Step 4: Responsive/reduced-motion CSS review**
  - no purple/glass fallback styles leak through from older sheets.

- [ ] **Step 5: Full web verification**
  - `pnpm --filter @wikicard/web test`
  - `pnpm --filter @wikicard/web typecheck`
  - `pnpm --filter @wikicard/web build`
  - Expected: all exit 0.

### Task 4: Whole repository verification and review

**Files:** no intended product-code changes unless verification finds defects.

- [ ] Run root lint/typecheck/test/build.
- [ ] Inspect GitHub Actions result.
- [ ] Review diff against both specs, especially the five Review Focus cases.
- [ ] Fix Critical/Important findings with a regression test where behavior is testable.
- [ ] Squash merge only after green CI.
