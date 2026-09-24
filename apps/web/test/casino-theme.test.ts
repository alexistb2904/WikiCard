import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const mainUrl = new URL("../src/main.tsx", import.meta.url);
const themeUrl = new URL("../src/casino.css", import.meta.url);
const arcadeUrl = new URL("../src/arcade.css", import.meta.url);

test("Arcade Royale remains the final global visual layer", async () => {
  const main = await readFile(mainUrl, "utf8");
  const direction = main.indexOf('import "./direction.css";');
  const casino = main.indexOf('import "./casino.css";');
  const arcade = main.indexOf('import "./arcade.css";');
  assert.ok(direction >= 0);
  assert.ok(casino > direction);
  assert.ok(arcade > casino);
  assert.equal(arcade, main.lastIndexOf('import "./arcade.css";'));
});

test("Playhouse Casino removes technical-grid styling and banned accent language", async () => {
  const css = await readFile(themeUrl, "utf8");
  assert.match(css, /--play-gold:\s*#f3bd63/i);
  assert.match(css, /--play-mint:\s*#82d8b7/i);
  assert.match(css, /--play-radius-lg:\s*26px/i);
  assert.doesNotMatch(css, /repeating-linear-gradient/i);
  assert.doesNotMatch(css, /\b(?:purple|pink)\b/i);
  const finalLayer = css.slice(css.lastIndexOf("Playhouse Casino"));
  assert.doesNotMatch(finalLayer, /background-size:\s*\d+px\s+\d+px/i);
  assert.match(finalLayer, /\.opening-stage-lines,[\s\S]*?display:\s*none/);
});

test("Playhouse Casino uses rounded tactile primitives instead of square dashboard chrome", async () => {
  const css = await readFile(themeUrl, "utf8");
  const finalLayer = css.slice(css.lastIndexOf("Playhouse Casino"));
  assert.match(finalLayer, /\.wc-panel\s*\{[\s\S]*?border-radius:\s*var\(--play-radius-lg\)/);
  assert.match(finalLayer, /\.wc-button\s*\{[\s\S]*?border-radius:\s*16px/);
  assert.match(finalLayer, /\.atlas-topbar\s*\{[\s\S]*?border-radius:\s*24px/);
  assert.match(finalLayer, /\.market-page\s+\.auction-card\s*\{[\s\S]*?border-radius:\s*24px/);
  assert.match(finalLayer, /\.admin-layout\s*\{[\s\S]*?border-radius:\s*28px/);
});

test("Playhouse Casino keeps meaningful motion and reduced-motion support", async () => {
  const css = await readFile(themeUrl, "utf8");
  const finalLayer = css.slice(css.lastIndexOf("Playhouse Casino"));
  assert.match(finalLayer, /@keyframes\s+playhouse-enter/);
  assert.match(finalLayer, /@keyframes\s+playhouse-bob/);
  const reduced = finalLayer.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*)\}\s*$/)?.[1] ?? "";
  assert.match(reduced, /animation:\s*none\s*!important/);
  assert.match(reduced, /transition:\s*none\s*!important/);
});


test("Arcade Royale final layer stays free of technical grids and banned accent language", async () => {
  const css = await readFile(arcadeUrl, "utf8");
  assert.doesNotMatch(css, /repeating-linear-gradient/i);
  assert.doesNotMatch(css, /\b(?:purple|pink)\b/i);
  assert.doesNotMatch(css, /background-size:\s*\d+px\s+\d+px/i);
  assert.match(css, /body::before,[\s\S]*?filter:\s*blur\(/);
  assert.match(css, /\.atlas-topbar\s*\{[\s\S]*?background:\s*transparent/);
});
