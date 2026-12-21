// Run: npm test  (node --test, no browser needed)
import {test} from 'node:test';
import assert from 'node:assert/strict';

import {
	bandAt,
	bandOfDistance,
	cellHash,
	createSegmentDistanceState,
	resolveNodeSegments,
	SEGMENT_GRID_TEX_WIDTH,
	SegmentGrid,
} from '../src/utils/segment_distance/index.js';

const T = [1, 2, 3];
const COLORS = [[1, 0, 0], [1, 0.5, 0], [1, 1, 0], [0, 1, 0]];
// One segment along x from (0,0,0) to (10,0,0).
const ONE = new Float64Array([0, 0, 0, 10, 0, 0]);

test('a distance exactly on a threshold goes to the more dangerous band', () => {
	assert.equal(bandOfDistance(1, T), 0);
	assert.equal(bandOfDistance(2, T), 1);
	assert.equal(bandOfDistance(3, T), 2);
	assert.equal(bandAt([5, 1, 0], ONE, T), 0);
	assert.equal(bandAt([5, 0, 2], ONE, T), 1);
	assert.equal(bandAt([5, 3, 0], ONE, T), 2);
});

test('just past a threshold goes to the next band; past the last is safe', () => {
	assert.equal(bandAt([5, 1.0001, 0], ONE, T), 1);
	assert.equal(bandAt([5, 3.0001, 0], ONE, T), 3);
	assert.equal(bandAt([5, 100, 0], ONE, T), 3);
	assert.equal(bandAt([5, 0, 0], new Float64Array(0), T), 3);
});

test('t is clamped to the segment ends', () => {
	// Beyond the end at x = 10: distance to (10,0,0) is sqrt(1.5² + 1.5²) ≈ 2.12.
	assert.equal(bandAt([11.5, 1.5, 0], ONE, T), 2);
	assert.equal(bandAt([-0.5, 0, 0], ONE, T), 0);
});

test('a zero-length segment measures from its single point', () => {
	const dot = new Float64Array([1, 1, 1, 1, 1, 1]);
	assert.equal(bandAt([1, 1, 2.5], dot, T), 1);
	assert.equal(bandAt([1, 1, 4.5], dot, T), 3);
});

test('minDistance skips a segment that is too close, for that point only', () => {
	const two = new Float64Array([
		0, 0, 0, 10, 0, 0, // the point sits on this one
		0, 2.5, 0, 10, 2.5, 0, // 2.5 m away
	]);
	assert.equal(bandAt([5, 0, 0], two, T, 0), 0);
	assert.equal(bandAt([5, 0, 0], two, T, 0.5), 2);
	// A distance equal to minDistance is kept (min_d <= distance).
	assert.equal(bandAt([5, 0.5, 0], two, T, 0.5), 0);
	// Every segment skipped: safe.
	assert.equal(bandAt([5, 0, 0], ONE, T, 0.5), 3);
});

test('nearest segment wins', () => {
	const two = new Float64Array([0, 0, 0, 10, 0, 0, 0, 0, 5, 10, 0, 5]);
	assert.equal(bandAt([5, 0, 4], two, T), 0);
	assert.equal(bandAt([5, 0, 2.5], two, T), 2);
});

test('state rejects bad input', () => {
	assert.throws(() => createSegmentDistanceState({segments: [0, 0, 0], thresholds: T, colors: COLORS}, 1));
	assert.throws(() => createSegmentDistanceState({segments: ONE, thresholds: [2, 1], colors: COLORS}, 1));
	assert.throws(() => createSegmentDistanceState({segments: ONE, thresholds: T, colors: COLORS.slice(1)}, 1));
	assert.throws(() => createSegmentDistanceState({segments: ONE, thresholds: [1, 2, 3, 4, 5, 6, 7, 8, 9], colors: []}, 1));
	assert.throws(() => createSegmentDistanceState({segments: ONE, thresholds: T, colors: COLORS, minDistance: -1}, 1));
	const flat = createSegmentDistanceState({segments: ONE, thresholds: T, colors: COLORS.flat()}, 1);
	assert.deepEqual(Array.from(flat.colorUniform.slice(0, 12)), COLORS.flat().map(Math.fround));
});

test('grid query returns every segment within reach (superset)', () => {
	const segs = randomSegments(400, 7);
	const grid = new SegmentGrid(segs, 3);
	const rng = lcg(11);
	for (let q = 0;q < 200;q++) {
		const x = rng() * 200 - 20, y = rng() * 200 - 20, r = rng() * 15;
		const got = new Set(grid.query(x, y, r));
		for (let i = 0;i < segs.length / 6;i++) {
			const o = i * 6;
			const minX = Math.min(segs[o], segs[o + 3]), maxX = Math.max(segs[o], segs[o + 3]);
			const minY = Math.min(segs[o + 1], segs[o + 4]), maxY = Math.max(segs[o + 1], segs[o + 4]);
			const near = minX <= x + r && maxX >= x - r && minY <= y + r && maxY >= y - r;
			if (near) {
				assert.ok(got.has(i), `segment ${i} missing from query (${x}, ${y}, ${r})`);
			}
		}
	}
});

// Soundness: whenever the resolver colours a whole node with one band,
// every point inside the node's sphere has that band by bandAt. When it goes
// per point, measuring against only the returned segments gives bandAt's band.
for (const minDistance of [0, 0.5]) {
	test(`resolver agrees with bandAt inside every node (minDistance ${minDistance})`, () => {
		const segs = randomSegments(150, 3);
		const state = createSegmentDistanceState({
			segments: segs,
			thresholds: T,
			colors: COLORS,
			minDistance,
		}, 1);
		const rng = lcg(5);
		let wholeNodes = 0, perPointNodes = 0;
		for (let n = 0;n < 300;n++) {
			const center = [rng() * 160, rng() * 160, rng() * 20];
			const radius = rng() * 6;
			const res = resolveNodeSegments(center, radius, state);
			if (res.band >= 0) wholeNodes++; else perPointNodes++;
			for (let p = 0;p < 40;p++) {
				const pt = randomInSphere(center, radius, rng);
				const expected = bandAt(pt, segs, T, minDistance);
				if (res.band >= 0) {
					assert.equal(res.band, expected, `node ${n} point ${p}`);
				} else {
					const sub = new Float64Array(res.indices.length * 6);
					res.indices.forEach((i, k) => sub.set(segs.subarray(i * 6, i * 6 + 6), k * 6));
					assert.equal(bandAt(pt, sub, T, minDistance), expected, `node ${n} point ${p} (per point)`);
				}
			}
		}
		assert.ok(wholeNodes > 0 && perPointNodes > 0, `both paths exercised (${wholeNodes} whole, ${perPointNodes} per point)`);
	});
}

test('nodes closer than minDistance always go per point', () => {
	const state = createSegmentDistanceState({segments: ONE, thresholds: T, colors: COLORS, minDistance: 0.5}, 1);
	// Sphere around (5, 0.2, 0) radius 0.1: every point is within 0.5 m (skipped → safe),
	// but lo < minDistance so it must not be resolved as a whole node.
	const res = resolveNodeSegments([5, 0.2, 0], 0.1, state);
	assert.equal(res.band, -1);
	assert.deepEqual(res.indices, [0]);
});

test('a node with nothing in reach is safe and needs no segments', () => {
	const state = createSegmentDistanceState({segments: ONE, thresholds: T, colors: COLORS}, 1);
	assert.deepEqual(resolveNodeSegments([5, 50, 0], 2, state), {band: 3, indices: []});
});

// The shader's per-point lookup, step for step, in float32: the point's cell
// and its 8 neighbours in the hashed grid, then the band rules.
function shaderBand(worldPoint, state) {
	const g = state.gpuGrid;
	const f = Math.fround;
	const W = SEGMENT_GRID_TEX_WIDTH;
	const p = [f(worldPoint[0] - g.origin[0]), f(worldPoint[1] - g.origin[1]), f(worldPoint[2] - g.origin[2])];
	const cx0 = Math.floor(f(p[0] / f(g.cellSize))), cy0 = Math.floor(f(p[1] / f(g.cellSize)));
	const minSq = f(state.minDistance * state.minDistance);
	let best = -1;
	for (let dy = -1;dy <= 1;dy++) {
		for (let dx = -1;dx <= 1;dx++) {
			const cx = cx0 + dx, cy = cy0 + dy;
			let h = cellHash(cx, cy, g.hashMask);
			for (let probe = 0;probe < 64;probe++) {
				const e = g.cellData.subarray(h * 4, h * 4 + 4);
				if (e[3] <= 0) break;
				if (e[0] === cx && e[1] === cy) {
					for (let k = 0;k < e[3];k++) {
						const idx = g.idxData[(e[2] + k) * 4];
						const a = g.segData.subarray(idx * 8, idx * 8 + 3);
						const b = g.segData.subarray(idx * 8 + 4, idx * 8 + 7);
						const segs = new Float64Array([...a, ...b]);
						const d2 = f(distSq(p, segs));
						if (d2 < minSq) continue;
						if (best < 0 || d2 < best) best = d2;
					}
					break;
				}
				h = (h + 1) & g.hashMask;
			}
		}
	}
	assert.ok(W > 0);
	if (best < 0) return state.thresholds.length;
	for (let i = 0;i < state.thresholds.length;i++) {
		const t = f(state.thresholds[i]);
		if (best <= f(t * t)) return i;
	}
	return state.thresholds.length;
}

function distSq(p, s) {
	const ab = [s[3] - s[0], s[4] - s[1], s[5] - s[2]];
	const ap = [p[0] - s[0], p[1] - s[1], p[2] - s[2]];
	const l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
	const t = l2 > 0 ? Math.min(1, Math.max(0, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / l2)) : 0;
	return (ap[0] - t * ab[0]) ** 2 + (ap[1] - t * ab[1]) ** 2 + (ap[2] - t * ab[2]) ** 2;
}

function nearThreshold(point, segs, edges) {
	for (let i = 0;i < segs.length / 6;i++) {
		const d = Math.sqrt(distSq(point, segs.subarray(i * 6, i * 6 + 6)));
		if (edges.some((e) => Math.abs(d - e) < 1e-3)) return true;
	}
	return false;
}

for (const [label, offset] of [['local', [0, 0, 0]], ['UTM-scale', [701380.41, 3144070.86, 234.15]]]) {
	for (const minDistance of [0, 0.5]) {
		test(`GPU grid lookup agrees with bandAt (${label} coordinates, minDistance ${minDistance})`, () => {
			const local = randomSegments(300, 9);
			const segs = local.map((v, i) => v + offset[i % 3]);
			const state = createSegmentDistanceState({segments: segs, thresholds: T, colors: COLORS, minDistance}, 1);
			const rng = lcg(21);
			let wrong = 0, near = 0;
			for (let n = 0;n < 4000;n++) {
				// Includes points outside the segments' box (negative cells).
				const pt = [rng() * 200 - 20 + offset[0], rng() * 200 - 20 + offset[1], rng() * 30 - 5 + offset[2]];
				const expected = bandAt(pt, segs, T, minDistance);
				if (shaderBand(pt, state) !== expected) {
					if (nearThreshold(pt, segs, [...T, minDistance])) near++; else wrong++;
				}
			}
			assert.equal(wrong, 0, `${wrong} wrong (${near} within 1 mm of an edge)`);
		});
	}
}

test('grid cells are never narrower than the last threshold', () => {
	const state = createSegmentDistanceState({segments: ONE, thresholds: [1, 2, 5], colors: COLORS, gridCellSize: 2}, 1);
	assert.equal(state.gpuGrid.cellSize, 5);
});

function lcg(seed) {
	let s = seed >>> 0;
	return () => {
		s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
		return s / 4294967296;
	};
}

function randomSegments(count, seed) {
	const rng = lcg(seed);
	const out = new Float64Array(count * 6);
	for (let i = 0;i < count;i++) {
		const x = rng() * 160, y = rng() * 160, z = rng() * 20;
		out.set([x, y, z, x + (rng() - 0.5) * 8, y + (rng() - 0.5) * 8, z + (rng() - 0.5) * 2], i * 6);
	}
	return out;
}

function randomInSphere(c, r, rng) {
	for (;;) {
		const x = rng() * 2 - 1, y = rng() * 2 - 1, z = rng() * 2 - 1;
		if (x * x + y * y + z * z <= 1) {
			return [c[0] + x * r, c[1] + y * r, c[2] + z * r];
		}
	}
}
