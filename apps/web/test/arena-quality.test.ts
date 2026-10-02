import assert from "node:assert/strict";
import test from "node:test";
import { chooseArenaQuality } from "../src/features/battle-arena/arenaQuality.ts";
import { remainingArenaSeconds } from "../src/features/battle-arena/arenaClock.ts";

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

test("the client clock cannot extend the server-authoritative timer", () => {
	const serverNow = "2026-09-26T12:00:00.000Z";
	const deadline = "2026-09-26T12:00:20.000Z";
	const localClock = Date.parse("2031-01-01T00:00:00.000Z");
	assert.equal(remainingArenaSeconds(deadline, serverNow, localClock, localClock), 20);
	assert.equal(remainingArenaSeconds(deadline, serverNow, localClock, localClock + 14_500), 6);
	assert.equal(remainingArenaSeconds(deadline, serverNow, localClock, localClock + 25_000), 0);
	assert.equal(remainingArenaSeconds(null, serverNow, localClock, localClock), 0);
});
