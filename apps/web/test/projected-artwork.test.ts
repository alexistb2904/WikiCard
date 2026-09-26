import assert from "node:assert/strict";
import test from "node:test";
import { quadToCssMatrix, type ScreenPoint } from "../src/features/battle-arena/projectedArtwork.ts";

test("projected artwork stays inside all four corners of its card under perspective", () => {
	const corners: [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint] = [
		{ x: 10, y: 20 }, { x: 110, y: 30 }, { x: 95, y: 140 }, { x: 0, y: 130 },
	];
	const matrix = quadToCssMatrix(corners, 392, 302);
	assert.ok(matrix);
	const values = matrix.slice("matrix3d(".length, -1).split(",").map(Number);
	for (const [index, [x, y]] of [[0, 0], [392, 0], [392, 302], [0, 302]].entries()) {
		const denominator = values[3]! * x + values[7]! * y + values[15]!;
		const projectedX = (values[0]! * x + values[4]! * y + values[12]!) / denominator;
		const projectedY = (values[1]! * x + values[5]! * y + values[13]!) / denominator;
		assert.ok(Math.abs(projectedX - corners[index]!.x) < .001);
		assert.ok(Math.abs(projectedY - corners[index]!.y) < .001);
	}
});

test("projected artwork rejects a collapsed surface", () => {
	const point = { x: 20, y: 30 };
	assert.equal(quadToCssMatrix([point, point, point, point], 392, 302), null);
});
