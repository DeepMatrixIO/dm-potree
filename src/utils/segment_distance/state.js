// Normalises setSegmentDistance() options into the state the renderer and the
// resolver read. Kept free of three.js so it can be tested in Node.

import {SEGMENT_DISTANCE_MAX_BANDS, validateThresholds} from './bands.js';
import {SegmentGrid} from './SegmentGrid.js';
import {simplifySegments} from './simplify.js';

/** Default and largest per-node segment count (the shader's per-point loop length). */
export const SEGMENT_DISTANCE_DEFAULT_MAX_SEGS = 64;
export const SEGMENT_DISTANCE_LIMIT_MAX_SEGS = 1024;

/**
 * @param {object} options
 * @param {Float64Array|number[]} options.segments flat world [ax, ay, az, bx, by, bz, ...]
 * @param {number[]} options.thresholds ascending, 1..8
 * @param {Array} options.colors thresholds.length + 1 colours, the last for safe:
 *   [r, g, b] in 0..1, {r, g, b}, or one flat array of 3 per colour
 * @param {number} [options.minDistance=0]
 * @param {number} [options.maxSegmentsPerNode=64]
 * @param {number} [options.gridCellSize] default: the last threshold, at least 1 m
 * @param {number} [options.simplifyTolerance=0] m; merge nearly straight runs of connected
 *   segments so big nodes stay within maxSegmentsPerNode. Distances move by at most this much
 * @param {boolean} [options.overlay=false] keep the active colour mode and recolour only
 *   points inside a threshold (the safe colour is then unused)
 * @param {number} version
 */
export function createSegmentDistanceState(options, version) {
	const {
		segments,
		thresholds,
		colors,
		minDistance = 0,
		maxSegmentsPerNode = SEGMENT_DISTANCE_DEFAULT_MAX_SEGS,
		gridCellSize,
		simplifyTolerance = 0,
		overlay = false,
	} = options;

	if (!segments || segments.length % 6 !== 0) {
		throw new Error('segment_distance: segments must be a flat array of 6 numbers per segment');
	}
	validateThresholds(thresholds);
	if (!Number.isFinite(minDistance) || minDistance < 0) {
		throw new Error('segment_distance: minDistance must be a finite number >= 0');
	}
	if (!Number.isFinite(simplifyTolerance) || simplifyTolerance < 0) {
		throw new Error('segment_distance: simplifyTolerance must be a finite number >= 0');
	}
	const maxSegs = Math.floor(maxSegmentsPerNode);
	if (!(maxSegs >= 1 && maxSegs <= SEGMENT_DISTANCE_LIMIT_MAX_SEGS)) {
		throw new Error(`segment_distance: maxSegmentsPerNode must be 1 to ${SEGMENT_DISTANCE_LIMIT_MAX_SEGS}`);
	}

	const n = thresholds.length;
	const thresholdUniform = new Float32Array(SEGMENT_DISTANCE_MAX_BANDS);
	thresholdUniform.set(thresholds);

	const colorUniform = new Float32Array(3 * (SEGMENT_DISTANCE_MAX_BANDS + 1));
	colorUniform.set(flattenColors(colors, n + 1));

	const input = segments instanceof Float64Array ? segments : Float64Array.from(segments);
	const segs = simplifySegments(input, simplifyTolerance);
	const last = thresholds[n - 1];
	const cellSize = gridCellSize > 0 ? gridCellSize : Math.max(last, 1);

	return {
		segments: segs,
		thresholds: Array.from(thresholds),
		thresholdUniform,
		colorUniform,
		minDistance,
		maxSegmentsPerNode: maxSegs,
		// Frame of the GPU copy (see gpu.js): keeps its 32-bit values corridor-sized.
		origin: segs.length >= 3 ? [segs[0], segs[1], segs[2]] : [0, 0, 0],
		overlay: !!overlay,
		version,
		grid: segs.length > 0 ? new SegmentGrid(segs, cellSize) : null,
	};
}

function flattenColors(colors, count) {
	if (!colors) {
		throw new Error('segment_distance: colors are required');
	}
	let flat;
	if (colors.length === count * 3 && typeof colors[0] === 'number') {
		flat = Array.from(colors);
	} else if (colors.length === count) {
		flat = [];
		for (const c of colors) {
			if (Array.isArray(c) || ArrayBuffer.isView(c)) {
				flat.push(c[0], c[1], c[2]);
			} else if (c && typeof c === 'object') {
				flat.push(c.r, c.g, c.b);
			} else {
				throw new Error('segment_distance: each colour is [r, g, b] or {r, g, b}');
			}
		}
	} else {
		throw new Error(`segment_distance: ${count} colours are required (one per threshold, plus safe)`);
	}
	if (flat.some((v) => !Number.isFinite(v))) {
		throw new Error('segment_distance: colour components must be finite numbers in 0..1');
	}
	return flat;
}
