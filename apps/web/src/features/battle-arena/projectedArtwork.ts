export type ScreenPoint = { x: number; y: number };

// Maps a flat DOM rectangle onto four projected corners of the card artwork.
export function quadToCssMatrix(
	[topLeft, topRight, bottomRight, bottomLeft]: [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint],
	width: number,
	height: number,
): string | null {
	const dx1 = topRight.x - bottomRight.x;
	const dx2 = bottomLeft.x - bottomRight.x;
	const dx3 = topLeft.x - topRight.x + bottomRight.x - bottomLeft.x;
	const dy1 = topRight.y - bottomRight.y;
	const dy2 = bottomLeft.y - bottomRight.y;
	const dy3 = topLeft.y - topRight.y + bottomRight.y - bottomLeft.y;
	const denominator = dx1 * dy2 - dx2 * dy1;
	if (Math.abs(denominator) < 1e-8 || width <= 0 || height <= 0) return null;
	const g = (dx3 * dy2 - dx2 * dy3) / denominator;
	const h = (dx1 * dy3 - dx3 * dy1) / denominator;
	const a = topRight.x - topLeft.x + g * topRight.x;
	const b = bottomLeft.x - topLeft.x + h * bottomLeft.x;
	const d = topRight.y - topLeft.y + g * topRight.y;
	const e = bottomLeft.y - topLeft.y + h * bottomLeft.y;
	const values = [
		a / width, d / width, 0, g / width,
		b / height, e / height, 0, h / height,
		0, 0, 1, 0,
		topLeft.x, topLeft.y, 0, 1,
	];
	return values.every(Number.isFinite) ? `matrix3d(${values.join(",")})` : null;
}
