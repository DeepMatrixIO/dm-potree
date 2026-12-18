// Default per-node resolver for the `segment_distance` colour mode.
//
// For a node's bounding sphere (world centre c, radius h) and each nearby
// segment at distance dc from c, every point of the node lies within
// [max(0, dc - h), dc + h] of that segment; with the node's box, within the
// tighter box-to-segment range (box.js). If one band covers the whole range
// of the nearest distance, the node is coloured with that band and the shader
// skips the per-point work. Otherwise the shader measures each point against
// the returned segments.

import {bandOfDistance, pointSegmentDistanceSq} from './bands.js';
import {boxSegmentRange} from './box.js';
import {levelForSpacing} from './state.js';

/** Resolution of one node. */
// {band: number, indices: number[], capped: boolean}
//   band >= 0: the whole node is this band; band = -1: per point against `indices`.
//   capped: more than maxSegmentsPerNode segments were relevant, so only the
//   maxSegmentsPerNode nearest the node are measured (approximate for that node).

/**
 * @param {number[]} center world [x, y, z] of the node's bounding sphere
 * @param {number} radius world radius of the node's bounding sphere
 * @param {object} state the material's segment-distance state (see PointCloudMaterial.setSegmentDistance)
 * @param {{min: number[], max: number[]}} [box] world AABB of the node, inside the sphere:
 *   gives tighter distance ranges, so more nodes resolve to one band
 * @param {number[]} [candidates] segments to consider instead of a grid query
 */
export function resolveNodeSegments(center, radius, state, box = null, candidates = null) {
	const {segments, thresholds, minDistance, maxSegmentsPerNode, grid} = state;
	const safe = thresholds.length;
	const last = thresholds[thresholds.length - 1];
	const h = radius > 0 ? radius : 0;

	if (!candidates) {
		candidates = grid
			? grid.query(center[0], center[1], h + last)
			: allIndices(Math.floor(segments.length / 6));
	}

	const near = [];
	let minLo = Infinity;
	let minHi = Infinity;
	// Upper bound on every point's nearest counted distance: a segment no point
	// can skip (lo >= minDistance) is at most its hi away from all of them.
	let reachBound = Infinity;
	let perPoint = false;

	for (let k = 0;k < candidates.length;k++) {
		const i = candidates[k];
		const dc = Math.sqrt(pointSegmentDistanceSq(center[0], center[1], center[2], segments, i));
		// Past the last threshold for every point: such a segment can only
		// give a safe distance, whether or not nearer ones are skipped.
		if (dc - h > last) {
			continue;
		}
		let lo, hi;
		if (box) {
			({lo, hi} = boxSegmentRange(box, segments, i));
			if (lo > last) {
				continue;
			}
		} else {
			lo = dc - h > 0 ? dc - h : 0;
			hi = dc + h;
		}
		if (lo < minDistance) {
			perPoint = true;
		} else if (hi < reachBound) {
			reachBound = hi;
		}
		if (lo < minLo) minLo = lo;
		if (hi < minHi) minHi = hi;
		near.push({i, dc, lo});
	}

	if (near.length === 0) {
		return {band: safe, indices: [], capped: false};
	}

	const lowBand = bandOfDistance(minLo, thresholds);
	if (!perPoint && lowBand === bandOfDistance(minHi, thresholds)) {
		return {band: lowBand, indices: [], capped: false};
	}

	// A segment farther than reachBound from every point is never the nearest
	// counted one, so dropping it changes no point's band.
	const reachable = near.filter((s) => s.lo <= reachBound);
	if (reachable.length <= maxSegmentsPerNode) {
		return {band: -1, indices: reachable.map((s) => s.i), capped: false};
	}

	// Too many for the shader: measure each point against the segments nearest
	// the node. Exact for points whose nearest segment is among them; a point
	// whose nearest segment was left out may read a larger distance.
	reachable.sort((a, b) => a.dc - b.dc);
	return {band: -1, indices: reachable.slice(0, maxSegmentsPerNode).map((s) => s.i), capped: true};
}

/**
 * Bands of the 8 octants of a box that needs per-point work: each is a band,
 * or -1 where the octant itself still needs per-point work. Octant o has the
 * upper half on x for bit 0, on y for bit 1, on z for bit 2. `candidates`
 * may be the box's own uncapped list: a segment it pruned is never nearest
 * to any point of the box, so not to any point of an octant either.
 */
export function resolveOctantBands(box, state, candidates = null) {
	const mid = [0, 1, 2].map((k) => (box.min[k] + box.max[k]) / 2);
	const half = [0, 1, 2].map((k) => (box.max[k] - box.min[k]) / 2);
	const radius = Math.hypot(half[0], half[1], half[2]) / 2;
	const bands = new Int32Array(8);
	for (let o = 0;o < 8;o++) {
		const min = [0, 1, 2].map((k) => ((o >> k) & 1 ? mid[k] : box.min[k]));
		const max = [0, 1, 2].map((k) => ((o >> k) & 1 ? box.max[k] : mid[k]));
		const center = [0, 1, 2].map((k) => (min[k] + max[k]) / 2);
		bands[o] = resolveNodeSegments(center, radius, state, {min, max}, candidates).band;
	}
	return bands;
}

/**
 * The `segmentDistanceResolver(node, ctx)` hook the renderer calls by default.
 * Measures against the precision level for the node's point spacing
 * (ctx.spacing); returned indices are into state.allSegments.
 */
export function defaultSegmentDistanceResolver(node, ctx) {
	const level = levelForSpacing(ctx.state, ctx.spacing || 0);
	const state = level === ctx.state.levels[0] ? ctx.state : {...ctx.state, segments: level.segments, grid: level.grid};
	const box = ctx.box || null;
	const res = resolveNodeSegments(ctx.center, ctx.radius, state, box);
	if (res.band >= 0) {
		return res;
	}
	const toAll = (i) => level.first + i;
	if (!box) {
		return {...res, indices: res.indices.map(toAll)};
	}
	// Octants that settle to one band skip the per-point loop in the shader.
	const octantBands = resolveOctantBands(box, state, res.capped ? null : res.indices);
	const indices = octantBands.every((b) => b >= 0) ? [] : res.indices.map(toAll);
	return {...res, indices, octantBands};
}

function allIndices(n) {
	const out = new Array(n);
	for (let i = 0;i < n;i++) {
		out[i] = i;
	}
	return out;
}
