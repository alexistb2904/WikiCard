# Premium TCG Experience Design

**Date:** 2026-09-23  
**Status:** Approved for implementation  
**Scope:** WikiCard visual system, navigation, home pack chamber, card presentation, collection/market/battle surface differentiation, pack-opening motion and audio synchronization.

## Product intent

WikiCard should feel like a collectible game client rather than a generated admin dashboard. The experience should be premium, legible and fast, with the emotional peak concentrated in card reveals. It may borrow pacing principles from modern TCG/sports-card openings, but must keep its own editorial-Wikipedia identity and avoid literal casino chrome or dark-pattern monetization.

## Visual direction: Collector Broadcast

### Foundation

- Near-black charcoal environment, warm paper/ivory typography, muted metal borders.
- One high-energy lime signal color is reserved for actionable system feedback, not used as a wash across every surface.
- Rarity owns color: normal screens remain neutral, while card-specific light is blue/cyan/gold/coral depending on rarity.
- Typography uses the existing loaded Bricolage Grotesque / Space Grotesk / IBM Plex Mono family, but typography scale and tracking are normalized.
- No purple gradients, repeated glass cards, random glow blobs, decorative orbits, or identical rounded rectangles for every page.

### Page identity

Common shell stays consistent, but each gameplay surface gets a distinct composition:

- **Home / Pack chamber:** quiet dark stage with one physical pack as the hero object and minimal stock/countdown HUD.
- **Collection:** archival binder/grid, filters as a slim tool rail, cards dominate the page.
- **Market:** exchange-board density, price/status typography, flatter rows/cards, less decorative framing.
- **Battle:** arena layout with stronger center axis and opponent/player separation.
- **Guild/leaderboard/quests:** editorial modules, not duplicates of the same panel template.

The work should primarily override/refactor existing CSS and selected components rather than rewriting every route.

## Navigation

Desktop top navigation shows four primary destinations:
- Accueil
- Collection
- Marché
- Combat

`Explorer` opens the remaining destinations in a compact command-board overlay. Account/audio/admin controls remain directly reachable. Mobile keeps the five-slot bottom dock.

Transitions:
- active-route background moves quickly (120–180 ms);
- overlay uses short opacity/translate motion, no spring overshoot;
- reduced-motion removes transforms.

## Card presentation

`WikiCard` remains the canonical component but gets clearer physical hierarchy:

- image occupies the dominant upper area;
- title and rarity remain readable before stats;
- attack/defense/value are arranged consistently;
- cards use restrained tilt/parallax only on pointer-capable devices;
- rarity changes finish/material, not the whole application.

Rarity treatments:
- BASIC / COMMON: matte print, almost no glow;
- ULTRA_COMMON: subtle cyan edge;
- RARE: cool edge light + short shimmer;
- ULTRA_RARE: stronger foil sweep;
- LEGENDARY: warm gold treatment + deeper shadow;
- MYTHIC: coral/white iridescence and unique reveal halo.

Missing images should never be the normal state after the Wikipedia pipeline; the existing fallback remains defensive only.

## Opening architecture

### State machine

Move sequencing decisions to `apps/web/src/lib/opening-flow.ts`.

Public interface:

```ts
export type OpeningPhase = "sealed" | "revealing" | "summary";

export interface OpeningState {
  phase: OpeningPhase;
  index: number;
  gathering: boolean;
}

export function initialOpeningState(): OpeningState;
export function beginOpening(cardCount: number): OpeningState;
export function advanceOpening(state: OpeningState, cardCount: number): OpeningState;
export function revealClass(rarity: Rarity): "standard" | "rare" | "epic" | "jackpot";
```

No phase transition depends on arbitrary UI timeouts for correctness.

### Shared physical pack

The home pack and opening pack use the same `PackVisual` markup and Framer Motion `layoutId="active-pack"`.

When opening data arrives:
1. modal stage mounts;
2. shared-layout animation moves the existing pack into the opening stage;
3. user tears that exact visual;
4. pack top separates while first card is already positioned underneath.

This fixes the current perceptual “new pack replaces old pack” problem.

### Reveal timing

- Tear input immediately starts tear sound and first-card sound/reveal.
- The first card rises from behind the packet with no blank intermediate frame.
- `advanceOpening()` changes the card synchronously with the input event.
- UI lock/unlock follows `onAnimationComplete`, not an arbitrary 90/150 ms timer.
- Image for card N+1 is preloaded while card N is visible.
- Keyboard and pointer inputs share the same action.
- Repeated input while transition is active is ignored.

### Rarity choreography

Animation intensity is data-driven via `revealClass()`:

- `standard`: 260–340 ms slide/scale, one soft click;
- `rare`: subtle environment dim + edge sweep;
- `epic` (ULTRA_RARE/LEGENDARY): brief hold, stronger light sweep and particles;
- `jackpot` (MYTHIC): unique radial flash, foil streak and longer settle, but no misleading near-miss or randomized delay.

The rarity is already decided by the server. Animation never simulates odds or fake anticipation.

### Last-card gathering

After the final card finishes its reveal animation, `onAnimationComplete` triggers summary mode. The last card travels to slot 5 while the first four materialize/recompose around it. Summary keeps all five visible, with “Autre pack” and “Retour”.

### Audio

Existing synthetic audio store stays. Add one explicit reveal trigger helper so animation and sound start from the same event handler. No audio waits on timers. Reduced-motion does not mute audio automatically.

## Motion and accessibility

- Framer Motion is the only animation runtime.
- Prefer opacity/transform; avoid layout-heavy filter animation loops.
- `prefers-reduced-motion` switches reveals to fades and removes parallax/particle travel.
- Focus remains inside the pack dialog while open; Escape shows summary first, then closes.
- Buttons retain visible focus states.
- Images use descriptive article alt text.

## Testing

Add lightweight web tests without a browser test framework:

- use Node 22's native TypeScript stripping (`node --experimental-strip-types --test`) for the pure opening-flow tests, avoiding an extra test-runtime dependency;
- add a web `test` script and include it in root `pnpm test`;
- test `opening-flow.ts` using Node test.

Required cases:
1. begin opening selects first card;
2. advance increments exactly once;
3. advancing final card marks gathering/summary path correctly;
4. extra advance at end is idempotent;
5. rarity classes map deterministically;
6. zero-card defensive input returns summary-safe state.

UI verification is typecheck + Vite build + manual structural review of rendered component logic. CI remains the merge gate.

## Performance constraints

- no new animation library;
- no remote raster assets added for decoration;
- next-card image preloading uses browser `Image`;
- expensive continuous animations are avoided;
- existing responsive breakpoints remain supported.

## Non-goals

- No monetization or real-money gambling mechanics.
- No fake “near miss”.
- No complete rewrite of every route.
- No Three.js/WebGL.
