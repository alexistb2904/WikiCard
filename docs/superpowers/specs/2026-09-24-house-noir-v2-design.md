# House Noir V2 - Visual System Redesign

## Intent

WikiCard should feel like a premium digital TCG played inside a private casino/collector club, not like a generic SaaS dashboard. The redesign removes the repeated square/grid language while preserving the existing flows, content hierarchy, accessibility and performance characteristics.

## Visual thesis

**Casino Nocturne / Collector Club:** matte obsidian and deep bottle-green atmosphere, warm ivory and aged-gold controls, acid-green only for positive/action feedback, ember-red only for risk/error, tactile card/foil materials, open editorial layouts, and selectively choreographed motion.

The interface should evoke a gaming table, ticket/cashier rail, collector binder and auction board rather than a stack of rounded dashboard cards.

## Hard constraints

- No purple or pink product accents.
- No graph-paper/checker/grid background on the page, opening scene, admin, or page sections.
- No repeated generic rounded rectangle container as the default grouping device.
- Avoid broad multi-stop gradients. Gradients are allowed only for localized material/rarity effects where they communicate foil/light.
- Maintain readable contrast and keyboard focus.
- Respect `prefers-reduced-motion`.
- Preserve the current React/Vite/Framer Motion stack; do not add a styling dependency.
- Do not redesign game mechanics or API behavior.
- Keep the existing rarity palette semantics: green/cyan/blue/gold/ember.
- Mobile and touch must remain fully usable.

## Global material language

### Background

- Base: solid near-black green/obsidian.
- Atmosphere: one low-opacity radial spotlight and fine monochrome grain through pseudo-elements.
- No linear grid lines, tiled square pattern, dashed technical frames, or repeated dot matrix.

### Surfaces

- `.wc-panel` becomes visually neutral/open by default: no rounded box, no generic fill, no default shadow.
- Components that genuinely need containment get a local treatment:
    - modal: dark raised sheet with soft shadow;
    - auction item: ticket/slip silhouette;
    - pack: foil object;
    - active guild: club crest/table plaque;
    - admin inspector: fixed operational drawer;
    - menus/popovers: small raised trays.
- Use separators, inset lines, asymmetric margins and whitespace before adding borders.

### Shape

- Large surfaces favor clipped/chamfered corners or open edges rather than ubiquitous 12–20px rounded rectangles.
- Circular shapes are reserved for avatar/chip/action affordances.
- Buttons use a ticket/chip-inspired bevel, not pill shapes by default.

### Typography

- Bricolage Grotesque stays as the strong display face.
- Instrument Sans stays for body/UI.
- IBM Plex Mono stays for odds/status/metadata.
- Headings use larger contrast and tighter tracking; supporting text remains compact.

## Navigation

- Desktop nav remains floating, but becomes a slim “dealer rail”: dark continuous strip, gold active marker sliding/lighting beneath the current route.
- Account/actions become small circular chips anchored to the rail.
- Explorer is a club menu with rows/tiles that use icons and whitespace, not a four-column dashboard mosaic.
- Mobile dock retains thumb reach and becomes a low-profile chip rail.

## Page composition

### Home

- Keep the pack as the sole hero object.
- Replace any panel-like HUD with two floating counters, connected by a thin rule.
- Add a soft elliptical table spotlight under the pack and subtle edge vignette.
- Open button receives a restrained breathing/shine cue only when a pack is available.

### Collection

- Toolbar becomes a continuous “binder index” rail, not a rounded card.
- Card grid stays because cards are the content; outer wrappers must disappear visually.
- List view becomes an open archival ledger with separators.

### Market

- Auctions become horizontal betting/auction slips with a clear price/time/action axis.
- Keep the card visual prominent; remove the feeling of repeated nested cards.

### Battle

- Compose an arena with a central axis and opposing zones rather than two generic panels.
- Deck rail reads like a hand/bench.
- Battle history becomes a match sheet.

### Quests

- Use ledger/mission strips with large sequence numbers and progress rails.
- Rewards read like chips/stamps, not nested pills.

### Guilds

- Use crest-led club plaques with variable vertical rhythm.
- Current guild receives a club-house treatment distinct from directory entries.

### Leaderboard

- Use a sports-book/table hierarchy: top three enlarged/offset, remaining rows as open standings.
- Avoid boxed rows.

### Admin

- Preserve information density.
- Navigation remains an operational rail.
- Lists and KPI regions should use rules and grouped typography instead of mosaics of little boxes.
- Inspector remains a contained workspace because it is a semantic drawer.

## Motion thesis

Motion should reward navigation and decisions without becoming constant ambient movement.

- Page entry: 220–320ms fade/translate, one choreography per route.
- Navigation: active marker and hover lift only.
- Interactive rows: 1–3px translate and highlight.
- Buttons: press depth + short specular sweep on primary actions.
- Pack/opening: retain the dedicated cinematic motion as the strongest animation in the product.
- No continuous floating/bouncing except the available-pack CTA’s very slow pulse.
- Reduced motion removes transforms/ambient animation while preserving state changes.

## Accessibility and performance

- Keep existing focus-visible handling; improve contrast where dark surfaces become more open.
- No motion required to understand state.
- No custom cursor, WebGL, video background, smooth-scroll library or heavy shader.
- Grain uses a single fixed pseudo-element.
- Avoid expensive large backdrop-filter surfaces except navigation/popovers.
- Do not hide content on mobile to achieve the look.

## Verification

- Static visual-contract tests assert final theme load order, banned color/grid language, neutral generic panels, and reduced-motion overrides.
- Full lint, typecheck, web/API/shared tests and production build must pass.
- Review responsive selectors for <= 860, <= 720 and <= 430 widths.
