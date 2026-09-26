import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const physicalUrl = new URL("../src/features/battle-arena/PhysicalWikiCard.tsx", import.meta.url);
const sceneUrl = new URL("../src/features/battle-arena/ArenaScene.tsx", import.meta.url);
const fallbackUrl = new URL("../src/features/battle-arena/BattleFallback2D.tsx", import.meta.url);
const responsiveCssUrl = new URL("../src/card-responsive.css", import.meta.url);
const fallbackCssUrl = new URL("../src/features/battle-arena/arena-2d-polish.css", import.meta.url);
const publicRoutesUrl = new URL("../../api/src/routes/public.routes.ts", import.meta.url);

test("3D cards keep a thin shell and project browser artwork into the face window", async () => {
	const physical = await readFile(physicalUrl, "utf8");
	assert.match(physical, /const CARD_HEIGHT = \.008/);
	assert.match(physical, /RoundedBox args=\{\[CARD_WIDTH, CARD_HEIGHT, CARD_DEPTH\]\}/);
	assert.match(physical, /quadToCssMatrix/);
	assert.match(physical, /\.applyMatrix4\(cardGroup\.current!\.matrixWorld\)\.project\(camera\)/);
	assert.match(physical, /host\.appendChild\(element\)/);
	assert.match(physical, /image\.src = firstSource/);
	assert.doesNotMatch(physical, /<Html/);
	assert.match(physical, /planeGeometry args=\{\[\.90, 1\.26\]\}/);
	assert.match(physical, /PWR " \+ placement\.card\.power/);
	assert.match(physical, /label: "ATK", value: placement\.card\.attack/);
	assert.match(physical, /label: "DEF", value: placement\.card\.defense/);
});

test("Wikipedia artwork has a CORS-safe public proxy for WebGL textures", async () => {
	const source = await readFile(publicRoutesUrl, "utf8");
	assert.match(source, /"\/public\/wikipedia-image"/);
	assert.match(source, /url\.hostname !== "upload\.wikimedia\.org"/);
	assert.match(source, /cross-origin-resource-policy", "cross-origin"/);
	assert.match(source, /cache-control", "public, max-age=604800/);
	assert.match(source, /MAX_WIKIMEDIA_IMAGE_BYTES/);
});

test("3D placement centers cards per player and keeps deck, score chips and board HUD separated", async () => {
	const scene = await readFile(sceneUrl, "utf8");
	assert.match(scene, /const offset = \(localIndex - \(rowSize - 1\) \/ 2\) \* spacing/);
	assert.match(scene, /rowSize === 2 \? 1\.04 : rowSize >= 3 \? 0?\.96 : 0/);
	assert.match(scene, /position=\{\[-4\.08, 0?\.05, 2\.17\]\}/);
	assert.match(scene, /opponent \? -4\.07 : -3\.33/);
	assert.match(scene, /position=\{\[4\.08, 0\.085, opponent \? -2\.27 : 2\.27\]\}/);
	assert.match(scene, /opponent \? -1\.72 : 2\.34/);
	assert.match(scene, /PROCHAIN/);
	assert.match(scene, /TOUR \$\{Math\.min\(arena\.turn, 5\)\} \/ 5/);
	assert.match(scene, /title="ADVERSAIRE"/);
	assert.match(scene, /title="VOUS"/);
	assert.match(scene, /meshBasicMaterial map=\{texture\}/);
});

test("3D camera zooms with the wheel and pans across the table without changing height or angle", async () => {
	const scene = await readFile(sceneUrl, "utf8");
	assert.match(scene, /canvas\.addEventListener\("wheel", onWheel, \{ passive: false \}\)/);
	assert.match(scene, /event\.button !== 2/);
	assert.match(scene, /new Plane\(new Vector3\(0, 1, 0\), 0\)/);
	assert.match(scene, /camera\.position\.x \+= previous\.x - current\.x/);
	assert.match(scene, /camera\.position\.z \+= previous\.z - current\.z/);
	assert.doesNotMatch(scene, /camera\.position\.y \+=/);
	assert.match(scene, /camera\.zoom = Math\.min\(2\.4, Math\.max\(0\.8,/);
	assert.match(scene, /canvas\.addEventListener\("contextmenu", preventMenu\)/);
});

test("WikiCard uses container queries and preserves primary card information in compact modes", async () => {
	const css = await readFile(responsiveCssUrl, "utf8");
	assert.match(css, /container-type:\s*inline-size/);
	assert.match(css, /container-name:\s*wiki-card/);
	assert.match(css, /@container wiki-card \(max-width: 220px\)/);
	assert.match(css, /@container wiki-card \(max-width: 175px\)/);
	assert.match(css, /@container wiki-card \(max-width: 140px\)/);
	assert.match(css, /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
	assert.match(css, /\.card-copy p \{\s*display: none;/);
	assert.doesNotMatch(css, /\.card-art\s*\{[^}]*display:\s*none/i);
	assert.doesNotMatch(css, /\.power-chip\s*\{[^}]*display:\s*none/i);
	assert.doesNotMatch(css, /\.card-copy h3\s*\{[^}]*display:\s*none/i);
});

test("2D arena stays compact and uses horizontal rails rather than vertically growing cards", async () => {
	const [source, css] = await Promise.all([readFile(fallbackUrl, "utf8"), readFile(fallbackCssUrl, "utf8")]);
	assert.match(source, /data-count=\{Math\.min\(entries\.length, 3\)\}/);
	assert.match(css, /height:\s*clamp\(430px, 56vh, 580px\)/);
	assert.match(css, /\.arena-2d-card-strip[\s\S]*?overflow-x:\s*auto/);
	assert.match(css, /grid-template-columns:\s*repeat\(3, minmax\(232px, 1fr\)\)/);
	assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});

const arenaPageUrl = new URL("../src/features/battle-arena/ArenaBattlePage.tsx", import.meta.url);
const battleDetailUrl = new URL("../src/pages/BattleDetailPage.tsx", import.meta.url);

test("arena-v1 keeps the direct zone-confirmation flow and owns its pending lobby", async () => {
	const [arenaPage, battleDetail] = await Promise.all([readFile(arenaPageUrl, "utf8"), readFile(battleDetailUrl, "utf8")]);
	assert.doesNotMatch(arenaPage, /JOUER LA CARTE/i);
	assert.match(arenaPage, /if \(battle\.status === "PENDING"\) return <ArenaPendingLobby/);
	assert.match(arenaPage, /setConfirmOpen\(true\)/);
	assert.match(arenaPage, /POUR GAGNER CETTE ZONE/);
	assert.match(arenaPage, /On additionne \{statNames\[battle\.arena\.currentRules\[zone\]\]\} des cartes de chaque joueur/);
	assert.match(arenaPage, /Le plus grand total gagne la zone \(\+1 point\)/);
	assert.match(arenaPage, /<span>FOCUS<\/span>|<span>FOCUS <strong>/);
	const arenaRoute = battleDetail.indexOf('battleEngineVersion === "arena-v1"');
	const legacyPending = battleDetail.indexOf('const needsAccept = data.status === "PENDING"');
	assert.ok(arenaRoute >= 0 && legacyPending >= 0 && arenaRoute < legacyPending, "arena-v1 must route before the legacy pending duel UI");
});
