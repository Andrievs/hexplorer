// Quick sanity checks for the hex math. Run: node --experimental-strip-types scripts/hex-test.ts
import {
	axialToPixel,
	pixelToAxial,
	axialToOffset,
	offsetToAxial,
	inBounds,
	levelBounds,
	axialsInRect
} from '../src/lib/hex.ts';

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
	if (!ok) {
		failures++;
		console.error(`FAIL: ${name}`, detail ?? '');
	}
}

// offset <-> axial round-trips, including negative columns/rows
for (let col = -53; col <= 53; col++) {
	for (let row = -53; row <= 53; row++) {
		const a = offsetToAxial(col, row);
		check('axial coords are integers', Number.isInteger(a.q) && Number.isInteger(a.r), { col, row, a });
		const o = axialToOffset(a.q, a.r);
		check('offset round-trip', o.col === col && o.row === row, { col, row, a, o });
	}
}

// pixel <-> axial round-trips at several sizes
for (const size of [8, 24, 64]) {
	for (let q = -30; q <= 30; q += 3) {
		for (let r = -30; r <= 30; r += 3) {
			const { x, y } = axialToPixel(q, r, size);
			const back = pixelToAxial(x, y, size);
			check('pixel round-trip', back.q === q && back.r === r, { size, q, r, back });
			// a point near the corner should still resolve to some integer hex
			const near = pixelToAxial(x + size * 0.45, y + size * 0.3, size);
			check('near-corner integers', Number.isInteger(near.q) && Number.isInteger(near.r));
		}
	}
}

// 100x100 bounds: exactly 10000 hexes in bounds
const b = levelBounds(100, 100);
check('bounds shape', b.colMin === -50 && b.colMax === 49 && b.rowMin === -50 && b.rowMax === 49, b);
let count = 0;
for (let col = -55; col <= 55; col++) {
	for (let row = -55; row <= 55; row++) {
		const a = offsetToAxial(col, row);
		if (inBounds(a.q, a.r, 100, 100)) count++;
	}
}
check('100x100 has 10000 hexes', count === 10000, count);
check('center in bounds', inBounds(0, 0, 100, 100));

// odd-sized level still works
const b3 = levelBounds(3, 3);
let count3 = 0;
for (let col = -5; col <= 5; col++) {
	for (let row = -5; row <= 5; row++) {
		const a = offsetToAxial(col, row);
		if (inBounds(a.q, a.r, 3, 3)) count3++;
	}
}
check('3x3 has 9 hexes', count3 === 9, { b3, count3 });

// culling: every in-bounds hex whose center is inside the rect must be returned
const got = axialsInRect(-200, -200, 200, 200, 24, 100, 100);
const gotSet = new Set(got.map((a) => `${a.q},${a.r}`));
let missing = 0;
for (let col = -20; col <= 20; col++) {
	for (let row = -20; row <= 20; row++) {
		const a = offsetToAxial(col, row);
		const p = axialToPixel(a.q, a.r, 24);
		if (p.x >= -200 && p.x <= 200 && p.y >= -200 && p.y <= 200 && !gotSet.has(`${a.q},${a.r}`)) {
			missing++;
		}
	}
}
check('culling misses no visible hex', missing === 0, missing);
check('culling result is bounded', got.length < 700, got.length);

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
