import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const mainUrl = new URL("../src/main.tsx", import.meta.url);
const shellUrl = new URL("../src/components/AppShell.tsx", import.meta.url);
const collectionUrl = new URL("../src/pages/CollectionPage.tsx", import.meta.url);
const audioUrl = new URL("../src/stores/audio.ts", import.meta.url);
const uiUrl = new URL("../src/components/ui.tsx", import.meta.url);
const arcadeUrl = new URL("../src/styles/core.css", import.meta.url);
const packOpeningUrl = new URL("../src/components/PackOpening.tsx", import.meta.url);
const authLandingUrl = new URL("../src/styles/auth.css", import.meta.url);
const brandUrl = new URL("../src/components/BrandMark.tsx", import.meta.url);

test("consolidated visual layers keep the intended cascade", async () => {
	const main = await readFile(mainUrl, "utf8");
	const core = main.indexOf('import "./styles/core.css";');
	const admin = main.indexOf('import "./styles/admin.css";');
	const cards = main.indexOf('import "./styles/cards.css";');
	const responsive = main.indexOf('import "./styles/responsive.css";');
	assert.ok(core >= 0);
	assert.ok(admin > core);
	assert.ok(cards > admin);
	assert.ok(responsive > cards);
});

test("player HUD uses the official brand assets and tactile explorer interactions", async () => {
	const shell = await readFile(shellUrl, "utf8");
	const brand = await readFile(brandUrl, "utf8");
	assert.match(shell, /BrandMark/);
	assert.match(shell, /playTone\("nav"\)/);
	assert.match(shell, /playTone\("cardSlide"\)/);
	assert.match(shell, /playTone\("cardFlip"\)/);
	assert.match(shell, /atlas-profile-card/);
	assert.match(shell, /JEU TCG/);
	assert.match(brand, /brand-icon\.png/);
	assert.match(brand, /brand-logo\.png/);
});

test("library detail is player-facing while rarity diagnostics stay admin-only", async () => {
	const source = await readFile(collectionUrl, "utf8");
	assert.match(source, /me\?\.role === "ADMIN"/);
	assert.match(source, /card-player-stats/);
	assert.match(source, /Provenance & droits/);
	assert.match(source, /description/i);
	assert.match(source, /rarity-admin-debug/);
	assert.match(source, /isAdmin &&/);
});

test("shared game controls have tactile sound feedback", async () => {
	const audio = await readFile(audioUrl, "utf8");
	const ui = await readFile(uiUrl, "utf8");
	assert.match(audio, /"tap"/);
	assert.match(audio, /"nav"/);
	assert.match(audio, /"drawer"/);
	assert.match(ui, /playTone\("tap"\)/);
});

test("arcade layer removes dashboard-grid language and uses rounded game surfaces", async () => {
	const css = await readFile(arcadeUrl, "utf8");
	assert.doesNotMatch(css, /\b(?:purple|pink)\b/i);
	assert.doesNotMatch(css, /repeating-linear-gradient/i);
	assert.doesNotMatch(css, /background-size:\s*\d+px\s+\d+px/i);
	assert.match(css, /--arcade-radius-xl:\s*30px/i);
	assert.match(css, /\.atlas-topbar\s*\{[\s\S]*?background:\s*transparent/i);
	assert.match(css, /\.atlas-route-strip\s*\{[\s\S]*?border-radius:\s*22px/i);
	assert.match(css, /\.wc-panel\s*\{[\s\S]*?border-radius:\s*var\(--arcade-radius-lg\)/i);
	assert.match(css, /\.battle-page\s+\.battle-layout\s*>\s*\.wc-panel\s*\{[\s\S]*?min-height:\s*0/i);
});

test("arcade layer preserves reduced motion support", async () => {
	const css = await readFile(arcadeUrl, "utf8");
	const reduced = css.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*)\}\s*$/)?.[1] ?? "";
	assert.match(reduced, /animation:\s*none\s*!important/);
	assert.match(reduced, /transition:\s*none\s*!important/);
});

test("card detail modal is portaled above the HUD and uses a compact dossier layout", async () => {
	const ui = await readFile(uiUrl, "utf8");
	const collection = await readFile(collectionUrl, "utf8");
	const css = await readFile(arcadeUrl, "utf8");
	assert.match(ui, /createPortal/);
	assert.match(ui, /wc-modal-body/);
	assert.match(collection, /className="card-detail-modal"/);
	assert.match(collection, /hideTitle/);
	assert.match(css, /\.wc-modal-backdrop\s*\{[\s\S]*?z-index:\s*300/i);
	assert.match(css, /\.card-detail-modal\s*\{[\s\S]*?max-height:\s*calc\(100dvh\s*-\s*40px\)/i);
	assert.match(css, /\.player-card-copy\s*\{[\s\S]*?grid-template-columns:\s*repeat\(\s*2\s*,\s*minmax\(\s*0\s*,\s*1fr\s*\)\s*\)/i);
});

test("image-less cards use the arcade fallback instead of legacy colored artwork", async () => {
	const css = await readFile(arcadeUrl, "utf8");
	assert.match(css, /\.card-art-fallback\s*\{[\s\S]*?background:\s*#1b2a25/i);
	assert.match(css, /\.card-art-fallback\s+svg\s*\{[\s\S]*?color:\s*var\(--arcade-gold\)/i);
});

test("pack opening owns the viewport and the login stays in the dark arcade theme", async () => {
	const opening = await readFile(packOpeningUrl, "utf8");
	const arcade = await readFile(arcadeUrl, "utf8");
	const auth = await readFile(authLandingUrl, "utf8");

	assert.match(opening, /createPortal/);
	assert.match(opening, /return createPortal\(stage, document\.body\)/);
	assert.match(arcade, /\.pack-stage\s*\{[\s\S]*?z-index:\s*360/i);
	assert.match(arcade, /\.pack-stage\s*\{[\s\S]*?width:\s*100vw/i);
	assert.match(arcade, /\.pack-stage \.opening-stage-lines\s*\{[\s\S]*?display:\s*none/i);
	assert.match(auth, /Dark arcade login \/ landing/);
	assert.match(auth, /\.landing-page\s*\{[\s\S]*?background:\s*var\(--arcade-bg\)/i);
	assert.match(auth, /\.landing-page \.landing-auth-form\s*\{[\s\S]*?background:\s*#182c27/i);
	assert.match(auth, /\.landing-hero::before\s*\{[\s\S]*?display:\s*none/i);
});

test("audio engine keeps real sound effects without background music", async () => {
	const audio = await readFile(audioUrl, "utf8");
	const shell = await readFile(shellUrl, "utf8");
	const opening = await readFile(packOpeningUrl, "utf8");
	const main = await readFile(mainUrl, "utf8");
	assert.doesNotMatch(audio, /fast_background\.mp3/);
	assert.doesNotMatch(audio, /MUSIC_FILE/);
	assert.doesNotMatch(audio, /musicEnabled/);
	assert.doesNotMatch(audio, /setMusic/);
	assert.match(audio, /cards-pack-open-/);
	assert.match(audio, /card-slide-/);
	assert.match(audio, /cards-pack-take-out-/);
	assert.match(audio, /coin_drop_0\.mp3/);
	assert.match(audio, /new Audio\(/);
	assert.doesNotMatch(audio, /createOscillator/);
	assert.doesNotMatch(audio, /createBuffer/);
	assert.match(audio, /sfxEnabled/);
	assert.match(audio, /setSoundEnabled/);
	assert.match(shell, /AudioSettingsPopover/);
	assert.match(opening, /playTone\("packTear"\)/);
	assert.match(opening, /playCardReveal/);
	assert.match(main, /AudioDirector/);
});

test("pack reveal keeps wrapper clear of the card and long titles keep sane word wrapping", async () => {
	const css = await readFile(arcadeUrl, "utf8");
	assert.match(css, /Pack reveal composition repair/);
	assert.match(css, /\.opening-physical-pack\s*\{[\s\S]*?--open-pack-x:\s*-56vw/i);
	assert.match(css, /\.opening-reveal-shell\s*\{[\s\S]*?grid-template-columns:\s*minmax\(300px, 360px\) minmax\(420px, 520px\)/i);
	assert.match(css, /\.reveal-copy h2\s*\{[\s\S]*?overflow-wrap:\s*break-word/i);
	assert.match(css, /\.reveal-copy h2\s*\{[\s\S]*?word-break:\s*normal/i);
});


test("rare reveals anchor aura and particles to the card visual", async () => {
	const opening = await readFile(packOpeningUrl, "utf8");
	const css = await readFile(arcadeUrl, "utf8");
	assert.match(opening, /phase-\$\{flow\.phase\}/);
	assert.match(opening, /className="reveal-card-visual"/);
	assert.match(opening, /reveal-card-aura/);
	assert.match(css, /\.reveal-card-visual\s*\{[\s\S]*?position:\s*relative/i);
	assert.match(css, /\.reveal-card-visual \.rarity-field\s*\{[\s\S]*?inset:\s*0/i);
	assert.match(css, /\.pack-stage\.phase-revealing::before\s*\{[\s\S]*?var\(--reveal-focus-x\)/i);
	assert.match(css, /\.pack-stage\.phase-revealing\.reveal-epic::after[\s\S]*?content:\s*none/i);
});

test("library exposes compact per-rarity totals from one summary request", async () => {
	const collection = await readFile(collectionUrl, "utf8");
	const css = await readFile(arcadeUrl, "utf8");
	assert.match(collection, /queryKey: \["library-summary"\]/);
	assert.match(collection, /"\/cards\/library-summary"/);
	assert.doesNotMatch(collection, /rarityValues\.map\(async/);
	assert.match(collection, /library-rarity-overview/);
	assert.match(collection, /aria-label="Nombre de cartes par rareté"/);
	assert.match(collection, /setRarity\(rarity === item \? "ALL" : item\)/);
	assert.match(css, /\.library-rarity-overview\s*\{[\s\S]*?display:\s*flex/i);
	assert.match(css, /\.library-rarity-overview button\s*\{[\s\S]*?min-height:\s*30px/i);
});
