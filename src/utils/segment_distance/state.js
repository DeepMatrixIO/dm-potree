// Normalises setSegmentDistance() options into the state the renderer and the
// resolver read. Kept free of three.js so it can be tested in Node.

import {SEGMENT_DISTANCE_MAX_BANDS, validateThresholds} from './bands.js';
import {SegmentGrid} from './SegmentGrid.js';
import {buildSegmentHashGrid} from './hashGrid.js';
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
 * @param {number} [options.maxSegmentsPerNode=64] longest per-node list; nodes needing more
 *   measure each point through the hash grid instead (exact, slower per point)
 * @param {number} [options.gridCellSize] XY cell edge, m; default the last threshold, at least
 *   1 m, and never below the last threshold. Smaller cells mean fewer segments per lookup
 * @param {number} [options.simplifyTolerance=0] m; merge nearly straight runs of connected
 *   segments so big nodes stay within maxSegmentsPerNode. Distances move by at most this much
 * @param {number} [options.coarseSimplifyTolerance=simplifyTolerance] m; largest tolerance for
 *   coarse nodes. Nodes use the largest tolerance under a tenth of their point spacing
 *   (see levelForSpacing), so far-zoomed nodes measure fewer segments
 * @param {number} [options.maxPointSize=0] px; draw points inside a threshold no larger than
 *   this, so coarse levels of detail do not inflate the coloured area. 0 = no cap
 * @param {boolean} [options.overlay=false] keep the active colour mode and recolour only
 *   points inside a threshold (the safe colour is then unused)
 * @param {number[]|null} [options.classifications] classification codes (0..255) to colour;
 *   points of any other class stay safe. Empty or omitted = every class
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
		coarseSimplifyTolerance = simplifyTolerance,
		maxPointSize = 0,
		overlay = false,
		classifications = null,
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
	if (!Number.isFinite(coarseSimplifyTolerance) || coarseSimplifyTolerance < simplifyTolerance) {
		throw new Error('segment_distance: coarseSimplifyTolerance must be finite and >= simplifyTolerance');
	}
	if (!Number.isFinite(maxPointSize) || maxPointSize < 0) {
		throw new Error('segment_distance: maxPointSize must be a finite number >= 0');
	}
	const classMask = classificationMask(classifications);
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
	const last = thresholds[n - 1];
	// At least the last threshold wide: a point's cell and its 8 neighbours
	// then list every segment that can put it inside a threshold.
	const cellSize = gridCellSize > 0 ? Math.max(gridCellSize, last) : Math.max(last, 1);
	const levels = buildLevels(input, simplifyTolerance, coarseSimplifyTolerance, cellSize);
	const segs = levels[0].segments;
	// Frame of the GPU copy (see gpu.js): keeps its 32-bit values corridor-sized.
	const origin = segs.length >= 3 ? [segs[0], segs[1], segs[2]] : [0, 0, 0];

	return {
		segments: segs,
		thresholds: Array.from(thresholds),
		thresholdUniform,
		colorUniform,
		minDistance,
		maxSegmentsPerNode: maxSegs,
		origin,
		maxPointSize,
		overlay: !!overlay,
		// One bit per classification code, 32 codes per int; null = every class.
		classMask,
		version,
		grid: levels[0].grid,
		// Over the finest level, whose indices are also allSegments indices.
		hashGrid: buildSegmentHashGrid(segs, origin, cellSize),
		// Precision levels, finest first; level k's segment i is allSegments segment levels[k].first + i.
		levels,
		allSegments: concatSegments(levels),
	};
}

/** Number of ints in a classification mask (32 codes each, 256 codes). */
export const SEGMENT_DISTANCE_CLASS_MASK_INTS = 8;

/**
 * Bit mask of the classification codes to colour, or null for every class.
 * Bit `c & 31` of int `c >> 5` is set for code c.
 */
export function classificationMask(classifications) {
	if (classifications === null || classifications === undefined) {
		return null;
	}
	if (!Array.isArray(classifications) && !ArrayBuffer.isView(classifications)) {
		throw new Error('segment_distance: classifications must be an array of codes 0..255');
	}
	if (classifications.length === 0) {
		return null;
	}
	const mask = new Int32Array(SEGMENT_DISTANCE_CLASS_MASK_INTS);
	for (const code of classifications) {
		if (!Number.isInteger(code) || code < 0 || code > 255) {
			throw new Error('segment_distance: classifications must be integer codes 0..255');
		}
		mask[code >> 5] |= 1 << (code & 31);
	}
	return mask;
}

/** True when `code` is coloured under `mask` (null = every class). */
export function classAllowed(mask, code) {
	if (!mask) {
		return true;
	}
	const c = Math.round(code);
	if (c < 0 || c > 255) {
		return false;
	}
	return ((mask[c >> 5] >>> (c & 31)) & 1) === 1;
}

// A node may use a level whose tolerance is at most this share of its point spacing.
const LEVEL_SPACING_SHARE = 0.1;

/** The coarsest precision level whose error stays under a tenth of the node's point spacing. */
export function levelForSpacing(state, spacing) {
	let chosen = state.levels[0];
	for (const level of state.levels) {
		if (level.tolerance <= spacing * LEVEL_SPACING_SHARE) {
			chosen = level;
		}
	}
	return chosen;
}

/** Tolerances fine, doubling, then coarse; each simplified from the input. */
function buildLevels(input, fine, coarse, cellSize) {
	const tolerances = [fine];
	for (let t = Math.max(fine, 0.01) * 2;t < coarse;t *= 2) {
		tolerances.push(t);
	}
	if (coarse > fine) {
		tolerances.push(coarse);
	}
	let first = 0;
	return tolerances.map((tolerance) => {
		const segments = simplifySegments(input, tolerance);
		const level = {tolerance, segments, grid: segments.length > 0 ? new SegmentGrid(segments, cellSize) : null, first};
		first += segments.length / 6;
		return level;
	});
}

function concatSegments(levels) {
	if (levels.length === 1) {
		return levels[0].segments;
	}
	const all = new Float64Array(levels.reduce((n, l) => n + l.segments.length, 0));
	let o = 0;
	for (const level of levels) {
		all.set(level.segments, o);
		o += level.segments.length;
	}
	return all;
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
