// Default per-node resolver for the `segment_distance` colour mode.
//
// For a node's bounding sphere (world centre c, radius h) and each nearby
// segment at distance dc from c, every point of the node lies within
// [max(0, dc - h), dc + h] of that segment. If one band covers the whole range
// of the nearest distance, the node is coloured with that band and the shader
// skips the per-point work. Otherwise the shader measures each point against
// the returned segments.

import {bandOfDistance, pointSegmentDistanceSq} from './bands.js';

/** Resolution of one node. */
// {band: number, indices: number[], capped: boolean}
//   band >= 0: the whole node is this band; band = -1: per point against `indices`.
//   capped: more than maxSegmentsPerNode segments were relevant, so the node
//   fell back to its lower-bound (most dangerous possible) band.

/**
 * @param {number[]} center world [x, y, z] of the node's bounding sphere
 * @param {number} radius world radius of the node's bounding sphere
 * @param {object} state the material's segment-distance state (see PointCloudMaterial.setSegmentDistance)
 */
export function resolveNodeSegments(center, radius, state) {
	const {segments, thresholds, minDistance, maxSegmentsPerNode, grid} = state;
	const safe = thresholds.length;
	const last = thresholds[thresholds.length - 1];
	const h = radius > 0 ? radius : 0;

	const candidates = grid
		? grid.query(center[0], center[1], h + last)
		: allIndices(Math.floor(segments.length / 6));

	const indices = [];
	let minLo = Infinity;
	let minHi = Infinity;
	let perPoint = false;

	for (let k = 0;k < candidates.length;k++) {
		const i = candidates[k];
		const dc = Math.sqrt(pointSegmentDistanceSq(center[0], center[1], center[2], segments, i));
		const lo = dc - h > 0 ? dc - h : 0;
		// Past the last threshold for every point: such a segment can only
		// give a safe distance, whether or not nearer ones are skipped.
		if (lo > last) {
			continue;
		}
		const hi = dc + h;
		if (lo < minDistance) {
			perPoint = true;
		}
		if (lo < minLo) minLo = lo;
		if (hi < minHi) minHi = hi;
		indices.push(i);
	}

	if (indices.length === 0) {
		return {band: safe, indices, capped: false};
	}

	const lowBand = bandOfDistance(minLo, thresholds);
	if (!perPoint && lowBand === bandOfDistance(minHi, thresholds)) {
		return {band: lowBand, indices: [], capped: false};
	}

	if (indices.length > maxSegmentsPerNode) {
		return {band: lowBand, indices: [], capped: true};
	}

	return {band: -1, indices, capped: false};
}

/** The `segmentDistanceResolver(node, ctx)` hook the renderer calls by default. */
export function defaultSegmentDistanceResolver(node, ctx) {
	return resolveNodeSegments(ctx.center, ctx.radius, ctx.state);
}

function allIndices(n) {
	const out = new Array(n);
	for (let i = 0;i < n;i++) {
		out[i] = i;
	}
	return out;
}
