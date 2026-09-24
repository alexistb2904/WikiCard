import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const mainUrl = new URL("../src/main.tsx", import.meta.url);
const themeUrl = new URL("../src/casino.css", import.meta.url);

test("House Noir is the final visual layer", async () => {
  const main = await readFile(mainUrl, "utf8");
  const direction = main.indexOf('import "./direction.css";');
  const casino = main.indexOf('import "./casino.css";');
  assert.ok(direction >= 0, "direction.css should still load as the compatibility base");
  assert.ok(casino > direction, "casino.css must load after every legacy visual layer");
});

test("House Noir removes generic AI grid and banned accent language", async () => {
  const css = await readFile(themeUrl, "utf8");
  assert.match(css, /--casino-felt:/);
  assert.match(css, /--casino-gold:/);
  assert.match(css, /--casino-emerald:/);
  assert.doesNotMatch(css, /repeating-linear-gradient/i);
  assert.doesNotMatch(css, /\b(?:purple|pink)\b/i);
  assert.doesNotMatch(css, /background-size:\s*\d+px\s+\d+px/i);
  assert.match(css, /\.opening-stage-lines\s*\{[^}]*display:\s*none/s);
});

test("House Noir keeps reduced-motion support", async () => {
  const css = await readFile(themeUrl, "utf8");
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.match(css, /animation:\s*none\s*!important/);
});


test("House Noir V2 uses open surfaces instead of dashboard cards", async () => {
  const css = await readFile(themeUrl, "utf8");
  assert.match(css, /\.wc-panel\s*\{[^}]*background:\s*transparent[^}]*border:\s*0[^}]*border-radius:\s*0[^}]*box-shadow:\s*none/s);
  assert.match(css, /\.quests-page\s+\.quest-card\s*\{[^}]*border-radius:\s*0[^}]*background:\s*transparent/s);
  assert.match(css, /\.leaderboard-page\s+\.leader-row[^\{]*\{[^}]*border-radius:\s*0[^}]*background:\s*transparent/s);
  assert.match(css, /clip-path:\s*polygon\(/i, "the final theme should include at least one chamfered/ticket silhouette");
});

test("House Noir V2 never reintroduces tiled page backgrounds", async () => {
  const css = await readFile(themeUrl, "utf8");
  const bodyBlock = css.match(/body\s*\{([\s\S]*?)\}/)?.[1] ?? "";
  assert.doesNotMatch(bodyBlock, /background-size\s*:/i);
  assert.doesNotMatch(bodyBlock, /repeating-(?:linear|radial)-gradient/i);
});

test("House Noir V2 reduced motion disables route and specular animations", async () => {
  const css = await readFile(themeUrl, "utf8");
  const reduced = css.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*)\}\s*$/)?.[1] ?? "";
  assert.match(reduced, /\.atlas-main\s*>\s*\*/);
  assert.match(reduced, /\.wc-button::after/);
  assert.match(reduced, /animation:\s*none\s*!important/);
});


test("House Noir V2 dealer rail does not clip navigation popovers", async () => {
  const css = await readFile(themeUrl, "utf8");
  const topbar = css.match(/\.atlas-topbar\s*\{([\s\S]*?)\}/)?.[1] ?? "";
  assert.doesNotMatch(topbar, /clip-path\s*:/i, "topbar clipping would cut off the audio popover");
  assert.doesNotMatch(topbar, /overflow\s*:\s*hidden/i);
});


test("House Noir V2 quest sequence numbers do not consume a grid column", async () => {
  const css = await readFile(themeUrl, "utf8");
  const counter = css.match(/\.quests-page\s+\.quest-card::before\s*\{([\s\S]*?)\}/)?.[1] ?? "";
  assert.match(counter, /position:\s*absolute/i);
  assert.match(counter, /left:\s*0/i);
});
