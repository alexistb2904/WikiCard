import assert from "node:assert/strict";
import test from "node:test";
import { chooseArenaQuality } from "../src/features/battle-arena/arenaQuality.ts";

test("WebGL failure selects a fully playable DOM board", () => {
	assert.equal(chooseArenaQuality({ webgl: false, reducedMotion: false, width: 1440, cores: 8 }), "2D");
});

test("small devices and reduced motion use the reduced rendering tier", () => {
	assert.equal(chooseArenaQuality({ webgl: true, reducedMotion: true, width: 1440, cores: 8 }), "REDUCED");
	assert.equal(chooseArenaQuality({ webgl: true, reducedMotion: false, width: 390, cores: 4, memory: 2 }), "REDUCED");
});

test("desktop hardware may use full effects and can manually opt into 2D", () => {
	const device = { webgl: true, reducedMotion: false, width: 1440, cores: 8, memory: 8 };
	assert.equal(chooseArenaQuality(device), "FULL");
	assert.equal(chooseArenaQuality({ ...device, preference: "2D" }), "2D");
});
