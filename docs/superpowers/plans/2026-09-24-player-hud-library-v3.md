# WikiCard Player HUD & Library V3 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild WikiCard’s player-facing HUD, card detail experience, shared game surfaces and admin styling into a rounded tactile casino-TCG interface while preserving existing behavior.

**Architecture:** Keep the current React routes and backend contracts. Introduce one final CSS override layer (`arcade.css`) for the new system, make minimal component changes for brand/navigation/audio/library semantics, and leave existing admin capability intact while re-skinning it.

**Tech Stack:** React 19, TypeScript 5.9, TanStack Query/Router, Framer Motion 12, Zustand, WebAudio, CSS.

**Spec:** `docs/superpowers/specs/2026-09-24-player-hud-library-v3-design.md`

## Global Constraints
- No purple or pink.
- No technical/repeating background grid.
- Avoid gradient-heavy surfaces.
- Preserve reduced-motion support.
- Rarity scoring/factors are player-hidden and admin-visible only.
- Existing admin capability and route contracts stay working.

## Review Focus
- Non-admin users must not see rarity score/factor explanation.
- Navbar must not clip long usernames/wallet values at desktop widths.
- Shared click sounds must not fire on disabled buttons.
- The final CSS layer must override legacy square/clip-path styles.
- Battle empty state must not create a giant blank panel.

---

### Task 1: Player experience regression tests
**Files:**
- Create: `apps/web/test/player-experience.test.ts`
- Modify: `apps/web/test/casino-theme.test.ts`

- [x] **Step 1: Write source-level RED tests** for final layer ordering, brand mark, sounds, admin-only rarity diagnostics and rounded arcade constraints.
- [ ] **Step 2: Run web tests and confirm the new assertions fail before implementation.**

### Task 2: HUD brand, navigation and shared UI sounds
**Files:**
- Create: `apps/web/src/components/BrandMark.tsx`
- Modify: `apps/web/src/components/AppShell.tsx`
- Modify: `apps/web/src/components/ui.tsx`
- Modify: `apps/web/src/stores/audio.ts`

- [ ] **Step 1:** Add the reusable WikiCard brand mark.
- [ ] **Step 2:** Restructure nav semantics into separate HUD islands and wire nav/drawer sound cues.
- [ ] **Step 3:** Add quiet `tap`, `nav`, and `drawer` WebAudio patterns.
- [ ] **Step 4:** Add shared button/tab sound feedback without changing caller APIs.
- [ ] **Step 5:** Run typecheck + targeted source tests.

### Task 3: Player-facing library card detail
**Files:**
- Modify: `apps/web/src/pages/CollectionPage.tsx`
- Modify: `apps/web/src/lib/types.ts` only if necessary.

- [ ] **Step 1:** Read `/me` role from query cache/API.
- [ ] **Step 2:** Replace rarity-formula-first modal with player stats, description, ownership/value and provenance/rights.
- [ ] **Step 3:** Add admin-only collapsed rarity diagnostic.
- [ ] **Step 4:** Add modal-open card feedback sound.
- [ ] **Step 5:** Run typecheck + targeted tests.

### Task 4: Final visual layer and screen composition
**Files:**
- Create: `apps/web/src/arcade.css`
- Modify: `apps/web/src/main.tsx`
- Modify: `apps/web/src/pages/BattlePage.tsx`
- Modify: `apps/web/test/casino-theme.test.ts`

- [ ] **Step 1:** Import `arcade.css` last.
- [ ] **Step 2:** Implement flat teal/cream/gold/mint/sky/coral tokens, rounded tactile primitives and no-grid body treatment.
- [ ] **Step 3:** Rework desktop HUD islands and responsive account behavior.
- [ ] **Step 4:** Rework battle composition and empty duel state.
- [ ] **Step 5:** Re-skin collection/modal/admin/market/shared controls with rounded surfaces and pressure states.
- [ ] **Step 6:** Add reduced-motion override.
- [ ] **Step 7:** Run web tests, repository typecheck/tests and production build.

### Task 5: Final review and merge
- [ ] **Step 1:** Review the whole branch against the screenshots and spec.
- [ ] **Step 2:** Fix Critical/Important findings using RED→GREEN tests.
- [ ] **Step 3:** Verify CI on exact head.
- [ ] **Step 4:** Merge only after green CI.
