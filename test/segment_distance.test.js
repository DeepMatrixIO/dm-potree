// Run: npm test  (node --test, no browser needed)
import {test} from 'node:test';
import assert from 'node:assert/strict';

import {
	bandAt,
	bandOfDistance,
	createSegmentDistanceState,
	nearestDistanceSq,
	resolveNodeSegments,
	resolveOctantBands,
	defaultSegmentDistanceResolver,
	levelForSpacing,
	SegmentGrid,
	cellHash,
	pointSegmentDistanceSq,
	classAllowed,
	classificationMask,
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
			maxSegmentsPerNode: 256,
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

for (const minDistance of [0, 0.5]) {
	test(`box resolver agrees with bandAt inside every box (minDistance ${minDistance})`, () => {
		const segs = randomSegments(150, 3);
		const state = createSegmentDistanceState({
			segments: segs, thresholds: T, colors: COLORS, minDistance, maxSegmentsPerNode: 256,
		}, 1);
		const rng = lcg(11);
		let wholeNodes = 0, perPointNodes = 0;
		for (let n = 0;n < 300;n++) {
			const half = rng() * 4;
			const c = [rng() * 160, rng() * 160, rng() * 20];
			const box = {min: c.map((v) => v - half), max: c.map((v) => v + half)};
			const res = resolveNodeSegments(c, half * Math.sqrt(3), state, box);
			if (res.band >= 0) wholeNodes++; else perPointNodes++;
			for (let p = 0;p < 40;p++) {
				// Corners included: the farthest points of the box.
				const pt = p < 8
					? [p & 1 ? box.max[0] : box.min[0], p & 2 ? box.max[1] : box.min[1], p & 4 ? box.max[2] : box.min[2]]
					: box.min.map((v, k) => v + rng() * (box.max[k] - v));
				const expected = bandAt(pt, segs, T, minDistance);
				if (res.band >= 0) {
					assert.equal(res.band, expected, `box ${n} point ${p}`);
				} else {
					const sub = new Float64Array(res.indices.length * 6);
					res.indices.forEach((i, k) => sub.set(segs.subarray(i * 6, i * 6 + 6), k * 6));
					assert.equal(bandAt(pt, sub, T, minDistance), expected, `box ${n} point ${p} (per point)`);
				}
			}
		}
		assert.ok(wholeNodes > 0 && perPointNodes > 0, `both paths exercised (${wholeNodes} whole, ${perPointNodes} per point)`);
	});
}

test('a box resolves to one band where its bounding sphere cannot', () => {
	// Cube of half-size 1 centred 2.5 m from the line: the box spans 1.5–3.64 m
	// (its farthest corner), the sphere 0.77–4.23 m. With thresholds [1, 1.4, 4]
	// the box is all band 2; the sphere's range covers every band.
	const thresholds = [1, 1.4, 4];
	const state = createSegmentDistanceState({segments: ONE, thresholds, colors: [...COLORS]}, 1);
	const c = [5, 2.5, 0];
	const box = {min: [4, 1.5, -1], max: [6, 3.5, 1]};
	assert.equal(resolveNodeSegments(c, Math.sqrt(3), state).band, -1);
	assert.equal(resolveNodeSegments(c, Math.sqrt(3), state, box).band, 2);
});

test('every point in a settled octant has that octant band', () => {
	const segs = randomSegments(150, 3);
	const state = createSegmentDistanceState({segments: segs, thresholds: T, colors: COLORS, minDistance: 0.5}, 1);
	const rng = lcg(23);
	let settled = 0;
	for (let n = 0;n < 200;n++) {
		const half = 1 + rng() * 4;
		const c = [rng() * 160, rng() * 160, rng() * 20];
		const box = {min: c.map((v) => v - half), max: c.map((v) => v + half)};
		const bands = resolveOctantBands(box, state);
		for (let p = 0;p < 60;p++) {
			const pt = box.min.map((v, k) => v + rng() * (box.max[k] - v));
			const o = (pt[0] >= c[0] ? 1 : 0) + (pt[1] >= c[1] ? 2 : 0) + (pt[2] >= c[2] ? 4 : 0);
			if (bands[o] < 0) continue;
			settled++;
			assert.equal(bands[o], bandAt(pt, segs, T, 0.5), `box ${n} point ${p} octant ${o}`);
		}
	}
	assert.ok(settled > 0);
});

test('octants restricted to the node list give the same bands as a full search', () => {
	const segs = randomSegments(150, 3);
	const state = createSegmentDistanceState({segments: segs, thresholds: T, colors: COLORS, minDistance: 0.5, maxSegmentsPerNode: 256}, 1);
	const rng = lcg(31);
	let compared = 0;
	for (let n = 0;n < 300;n++) {
		const half = 0.5 + rng() * 5;
		const c = [rng() * 160, rng() * 160, rng() * 20];
		const box = {min: c.map((v) => v - half), max: c.map((v) => v + half)};
		const node = resolveNodeSegments(c, half * Math.sqrt(3), state, box);
		if (node.band >= 0 || node.capped) continue;
		compared++;
		assert.deepEqual(Array.from(resolveOctantBands(box, state, node.indices)), Array.from(resolveOctantBands(box, state)), `box ${n}`);
	}
	assert.ok(compared > 20, `${compared} boxes compared`);
});

test('coarse nodes use a coarser precision level, fine nodes the finest', () => {
	const a = 600, L = 100, n = 100, segs = [];
	const z = (x) => a * Math.cosh((x - L / 2) / a) - a;
	for (let i = 0;i < n - 1;i++) {
		const x0 = L * i / (n - 1), x1 = L * (i + 1) / (n - 1);
		segs.push(x0, 0, z(x0), x1, 0, z(x1));
	}
	const state = createSegmentDistanceState({
		segments: segs, thresholds: T, colors: COLORS, simplifyTolerance: 0.02, coarseSimplifyTolerance: 0.1,
	}, 1);
	assert.deepEqual(state.levels.map((l) => l.tolerance), [0.02, 0.04, 0.08, 0.1]);
	// A level is usable when its tolerance is at most a tenth of the spacing.
	assert.equal(levelForSpacing(state, 0.05), state.levels[0]); // nothing fits: finest
	assert.equal(levelForSpacing(state, 0.5), state.levels[1]);  // 4 cm <= 5 cm
	assert.equal(levelForSpacing(state, 0.8), state.levels[2]);  // 8 cm <= 8 cm
	assert.equal(levelForSpacing(state, 5), state.levels[3]);

	// Every returned index is a segment of the chosen level inside allSegments.
	const coarse = levelForSpacing(state, 5);
	const res = defaultSegmentDistanceResolver(null, {center: [50, 0.5, 0], radius: 20, state, spacing: 5});
	assert.equal(res.band, -1);
	const count = coarse.segments.length / 6;
	for (const i of res.indices) {
		assert.ok(i >= coarse.first && i < coarse.first + count, `index ${i} outside the coarse level`);
	}
});

test('nodes closer than minDistance always go per point', () => {
	const state = createSegmentDistanceState({segments: ONE, thresholds: T, colors: COLORS, minDistance: 0.5}, 1);
	// Sphere around (5, 0.2, 0) radius 0.1: every point is within 0.5 m (skipped → safe),
	// but lo < minDistance so it must not be resolved as a whole node.
	const res = resolveNodeSegments([5, 0.2, 0], 0.1, state);
	assert.equal(res.band, -1);
	assert.deepEqual(res.indices, [0]);
});

test('over maxSegmentsPerNode hands the node to the hash-grid lookup', () => {
	const many = [];
	for (let i = 0;i < 10;i++) many.push(0, i * 0.1, 0, 10, i * 0.1, 0);
	const state = createSegmentDistanceState({
		segments: many, thresholds: T, colors: COLORS, maxSegmentsPerNode: 4,
	}, 1);
	const res = resolveNodeSegments([5, 2, 0], 1.5, state);
	assert.equal(res.capped, true);
	assert.equal(res.band, -1);
	assert.deepEqual(res.indices, []);
});

test('segments that can never be nearest are dropped from a node', () => {
	// A near line 0.3–1.3 m from every point, and a parallel one at least
	// 1.7 m away: the far one is within reach of the thresholds but can never be nearest.
	const segs = new Float64Array([0, 0, 0, 10, 0, 0, 0, 3, 0, 10, 3, 0]);
	const state = createSegmentDistanceState({segments: segs, thresholds: T, colors: COLORS}, 1);
	const res = resolveNodeSegments([5, 0.8, 0], 0.5, state);
	assert.equal(res.band, -1);
	assert.deepEqual(res.indices, [0]);
});

test('simplifyTolerance keeps every vertex within tolerance and cuts a sampled curve', () => {
	const a = 600, L = 100, n = 100, segs = [];
	const z = (x) => a * Math.cosh((x - L / 2) / a) - a;
	for (let i = 0;i < n - 1;i++) {
		const x0 = L * i / (n - 1), x1 = L * (i + 1) / (n - 1);
		segs.push(x0, 0, z(x0), x1, 0, z(x1));
	}
	const tol = 0.02;
	const state = createSegmentDistanceState({segments: segs, thresholds: T, colors: COLORS, simplifyTolerance: tol}, 1);
	const kept = state.segments.length / 6;
	assert.ok(kept < 20, `expected under 20 segments, got ${kept}`);
	for (let i = 0;i < n;i++) {
		const x = L * i / (n - 1);
		const d = Math.sqrt(nearestDistanceSq([x, 0, z(x)], state.segments));
		assert.ok(d <= tol + 1e-12, `vertex ${i} is ${d} m from the simplified line`);
	}
});

test('simplifyTolerance never joins separate polylines', () => {
	// Two collinear lines with a gap: they must stay two lines.
	const segs = new Float64Array([0, 0, 0, 1, 0, 0, 1, 0, 0, 2, 0, 0, 3, 0, 0, 4, 0, 0]);
	const state = createSegmentDistanceState({segments: segs, thresholds: T, colors: COLORS, simplifyTolerance: 0.1}, 1);
	assert.deepEqual(Array.from(state.segments), [0, 0, 0, 2, 0, 0, 3, 0, 0, 4, 0, 0]);
});

test('a node with nothing in reach is safe and needs no segments', () => {
	const state = createSegmentDistanceState({segments: ONE, thresholds: T, colors: COLORS}, 1);
	assert.deepEqual(resolveNodeSegments([5, 50, 0], 2, state), {band: 3, indices: [], capped: false});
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

// The shader's grid lookup (segmentDistanceGridBestSq) step for step in
// float32: the point's cell and its 8 neighbours, then the band rules.
function gridShaderBand(worldPoint, state) {
	const f = Math.fround, g = state.hashGrid, o = state.origin, segs = state.segments;
	const p = [f(worldPoint[0] - o[0]), f(worldPoint[1] - o[1]), f(worldPoint[2] - o[2])];
	const cx0 = Math.floor(f(p[0] / f(g.cellSize))), cy0 = Math.floor(f(p[1] / f(g.cellSize)));
	const minSq = f(state.minDistance * state.minDistance);
	let best = -1;
	for (let dy = -1;dy <= 1;dy++) {
		for (let dx = -1;dx <= 1;dx++) {
			const cx = cx0 + dx, cy = cy0 + dy;
			for (let h = cellHash(cx, cy, g.hashMask), probe = 0;probe < 64;probe++, h = (h + 1) & g.hashMask) {
				const [sx, sy, start, count] = g.slots.subarray(4 * h, 4 * h + 4);
				if (count <= 0) break;
				if (sx !== cx || sy !== cy) continue;
				for (let k = 0;k < count;k++) {
					const i = 6 * g.indices[start + k];
					const local = [0, 1, 2, 3, 4, 5].map((j) => f(segs[i + j] - o[j % 3]));
					const d2 = f(pointSegmentDistanceSq(p[0], p[1], p[2], local, 0));
					if (d2 >= minSq && (best < 0 || d2 < best)) best = d2;
				}
				break;
			}
		}
	}
	if (best < 0) return state.thresholds.length;
	const band = state.thresholds.findIndex((t) => best <= f(t * t));
	return band < 0 ? state.thresholds.length : band;
}

function nearAnEdge(point, segs, edges) {
	for (let i = 0;i < segs.length / 6;i++) {
		const d = Math.sqrt(pointSegmentDistanceSq(point[0], point[1], point[2], segs, i));
		if (edges.some((e) => Math.abs(d - e) < 1e-3)) return true;
	}
	return false;
}

for (const [label, offset] of [['local', [0, 0, 0]], ['UTM-scale', [701380.41, 3144070.86, 234.15]]]) {
	for (const minDistance of [0, 0.5]) {
		test(`hash-grid lookup agrees with bandAt (${label} coordinates, minDistance ${minDistance})`, () => {
			const segs = Float64Array.from(randomSegments(300, 9), (v, i) => v + offset[i % 3]);
			const state = createSegmentDistanceState({segments: segs, thresholds: T, colors: COLORS, minDistance}, 1);
			const rng = lcg(21);
			let wrong = 0, near = 0;
			for (let n = 0;n < 4000;n++) {
				// Includes points outside the segments' box (negative cells).
				const pt = [rng() * 200 - 20 + offset[0], rng() * 200 - 20 + offset[1], rng() * 30 - 5 + offset[2]];
				if (gridShaderBand(pt, state) !== bandAt(pt, segs, T, minDistance)) {
					if (nearAnEdge(pt, segs, [...T, minDistance])) near++; else wrong++;
				}
			}
			assert.equal(wrong, 0, `${wrong} wrong (${near} within 1 mm of an edge)`);
		});
	}
}

test('hash-grid cells are never narrower than the last threshold', () => {
	const state = createSegmentDistanceState({segments: ONE, thresholds: [1, 2, 5], colors: COLORS, gridCellSize: 2}, 1);
	assert.equal(state.hashGrid.cellSize, 5);
});

test('classifications build a mask of the listed codes; empty or omitted means every class', () => {
	const all = createSegmentDistanceState({segments: ONE, thresholds: T, colors: COLORS}, 1);
	assert.equal(all.classMask, null);
	assert.equal(createSegmentDistanceState({segments: ONE, thresholds: T, colors: COLORS, classifications: []}, 1).classMask, null);

	const veg = createSegmentDistanceState({segments: ONE, thresholds: T, colors: COLORS, classifications: [3, 4, 5, 255]}, 1);
	for (const code of [3, 4, 5, 255]) {
		assert.equal(classAllowed(veg.classMask, code), true, `code ${code}`);
	}
	for (const code of [0, 1, 2, 6, 31, 32, 254]) {
		assert.equal(classAllowed(veg.classMask, code), false, `code ${code}`);
	}
	// Bit 31 of an int (code 31, 63, ...) survives the signed Int32Array.
	assert.equal(classAllowed(classificationMask([31, 63]), 31), true);
	assert.equal(classAllowed(classificationMask([31, 63]), 63), true);
	assert.equal(classAllowed(null, 17), true);
});

test('classifications reject codes outside 0..255', () => {
	assert.throws(() => classificationMask([256]));
	assert.throws(() => classificationMask([-1]));
	assert.throws(() => classificationMask([2.5]));
	assert.throws(() => classificationMask('5'));
});
