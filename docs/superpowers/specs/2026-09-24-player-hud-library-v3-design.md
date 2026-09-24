# WikiCard Player HUD & Library V3 Design

## Intent

WikiCard must feel like a polished collectible game rather than a SaaS dashboard. The visual direction is playful and slightly childlike without becoming toyish: tactile controls, rounded shapes, responsive motion and distinct screen personalities.

## Global visual language

- Background: near-flat deep teal/ink. No technical grid, no repeating-line texture.
- Palette: cream, honey gold, mint, sky blue and coral accents. No purple or pink.
- Gradients are not a primary surface language; use flat materials, blur halos and rarity-only foil effects.
- Rounded geometry: 14–30px radii, soft but deliberate.
- Depth: short offset shadows that make buttons and panels feel pressable.
- Motion: 140–320ms, spring/ease-out, meaningful hover/press/enter states only.
- Respect `prefers-reduced-motion`.

## Navigation & brand

- Break the monolithic topbar into three HUD islands: brand, primary routes, account/actions.
- New WikiCard brand mark: two-card visual identity with a bold W and warm gold/mint palette.
- Keep brand text “WikiCard” + JEU TCG”.
- Active navigation reads like a selected game tab, not a website nav item.
- Fix account clipping by using content-sized account islands and responsive hiding priorities.
- Navigation, explorer, tabs and primary buttons receive quiet game UI sound feedback.

## Library card detail

Player view should never explain the rarity formula.
The modal should show:

- card art;
- rarity, ownership and market value;
- ATK / DEF / PWR in a visual stat strip;
- article description;
- friendly audience/source context;
- Wikipedia source link;
- image source link when available;
- “Provenance & droits” copy explaining that Wikipedia text and Wikimedia media have source-specific attribution/licensing.

Admins additionally get a collapsed “Diagnostic rareté” section containing rarity score and factor breakdown.

## Battle & shared screen composition

- Reduce giant empty panels.
- Challenge form becomes a compact actionable arena card.
- Duel history gets an intentional empty state instead of a large blank rectangle.
- Shared panels are rounded and tactile; dense tables can remain flatter where readability needs it.

## Admin

Keep the existing deep feature set (users, inventory, catalogue, Wikipedia, economy, auctions, battles, audit, dangerous zone) and re-skin it as a control-room game surface:

- rounded rail navigation;
- visual KPI chips;
- clearer inspection drawers;
- cards remain a real card grid;
- destructive actions stay visually isolated.

## Audio

- Add distinct UI cues for tap, nav and drawer/explorer.
- Keep pack-opening rarity sounds stronger than normal UI sounds.
- Sounds must be short and low-volume enough to avoid fatigue.

## Accessibility & responsive

- Keyboard focus remains visible.
- Text contrast remains high on dark surfaces.
- Mobile keeps the bottom dock.
- Reduced motion disables transform-based flourish animations.
- Player and admin semantics remain unchanged.

## Verification

- Source tests enforce final visual layer ordering, banned palette/grid patterns, player/admin separation in library, and sound hooks.
- Typecheck, web tests, repository tests and production build must pass before merge.
