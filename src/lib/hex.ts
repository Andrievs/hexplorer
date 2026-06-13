// Hex grid math for flat-top hexagons in axial coordinates (q, r).
// The third cube coordinate is implicit: s = -q - r.
// Reference: https://www.redblobgames.com/grids/hexagons/

export interface Axial {
	q: number;
	r: number;
}

export const SQRT3 = Math.sqrt(3);

// Center of hex (q, r) in pixels, for hexes with corner radius `size`.
export function axialToPixel(q: number, r: number, size: number): { x: number; y: number } {
	return {
		x: size * 1.5 * q,
		y: size * (SQRT3 * 0.5 * q + SQRT3 * r)
	};
}

// Inverse of axialToPixel: which hex contains this pixel?
export function pixelToAxial(x: number, y: number, size: number): Axial {
	const qf = (2 / 3) * (x / size);
	const rf = (-1 / 3) * (x / size) + (SQRT3 / 3) * (y / size);
	return axialRound(qf, rf);
}

// Round fractional axial coordinates to the nearest hex (via cube rounding).
export function axialRound(qf: number, rf: number): Axial {
	const sf = -qf - rf;
	let q = Math.round(qf);
	let r = Math.round(rf);
	const s = Math.round(sf);
	const dq = Math.abs(q - qf);
	const dr = Math.abs(r - rf);
	const ds = Math.abs(s - sf);
	if (dq > dr && dq > ds) {
		q = -r - s;
	} else if (dr > ds) {
		r = -q - s;
	}
	return { q, r };
}

// The six corners of hex (q, r), starting at the rightmost point.
export function hexCorners(q: number, r: number, size: number): Array<{ x: number; y: number }> {
	const { x, y } = axialToPixel(q, r, size);
	const corners = [];
	for (let i = 0; i < 6; i++) {
		const angle = (Math.PI / 3) * i;
		corners.push({ x: x + size * Math.cos(angle), y: y + size * Math.sin(angle) });
	}
	return corners;
}

// Number of hex steps between two hexes, center to center (axial/cube
// distance). Multiplying by a map's per-hex scale gives a real-world distance.
export function hexDistance(a: Axial, b: Axial): number {
	return (Math.abs(a.q - b.q) + Math.abs(a.q + a.r - b.q - b.r) + Math.abs(a.r - b.r)) / 2;
}

// Maps are rectangular in "odd-q" offset coordinates (col, row) so that a
// 100x100 map looks like a rectangle on screen. Hexes are stored in axial
// coordinates, so we convert to offset only for bounds checks.
export function axialToOffset(q: number, r: number): { col: number; row: number } {
	return { col: q, row: r + (q - (q & 1)) / 2 };
}

export function offsetToAxial(col: number, row: number): Axial {
	return { q: col, r: row - (col - (col & 1)) / 2 };
}

// Bounds of a width x height map, centered on hex (0, 0).
export function mapBounds(width: number, height: number) {
	const colMin = -Math.floor(width / 2);
	const rowMin = -Math.floor(height / 2);
	return { colMin, colMax: colMin + width - 1, rowMin, rowMax: rowMin + height - 1 };
}

export function inBounds(q: number, r: number, width: number, height: number): boolean {
	const { col, row } = axialToOffset(q, r);
	const b = mapBounds(width, height);
	return col >= b.colMin && col <= b.colMax && row >= b.rowMin && row <= b.rowMax;
}

// All axial coordinates whose hex could be visible in the pixel rectangle
// [x0, x1] x [y0, y1] — used for viewport culling. Iterates offset rows and
// columns, which map cleanly to a pixel rectangle for flat-top hexes.
export function axialsInRect(
	x0: number,
	y0: number,
	x1: number,
	y1: number,
	size: number,
	width: number,
	height: number
): Axial[] {
	const b = mapBounds(width, height);
	const colLo = Math.max(b.colMin, Math.floor(x0 / (size * 1.5)) - 1);
	const colHi = Math.min(b.colMax, Math.ceil(x1 / (size * 1.5)) + 1);
	const rowH = size * SQRT3;
	const rowLo = Math.max(b.rowMin, Math.floor(y0 / rowH) - 1);
	const rowHi = Math.min(b.rowMax, Math.ceil(y1 / rowH) + 1);
	const out: Axial[] = [];
	for (let col = colLo; col <= colHi; col++) {
		for (let row = rowLo; row <= rowHi; row++) {
			out.push(offsetToAxial(col, row));
		}
	}
	return out;
}
