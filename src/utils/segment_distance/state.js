// Normalises setSegmentDistance() options into the state the renderer and the
// resolver read. Kept free of three.js so it can be tested in Node.

import {SEGMENT_DISTANCE_MAX_BANDS, validateThresholds} from './bands.js';
import {SegmentGrid} from './SegmentGrid.js';
import {buildSegmentGridTextures} from './gpuGrid.js';

/** Loop bounds compiled into the shader (see pointcloud.vs). */
export const SEGMENT_DISTANCE_MAX_PROBES = 64;
export const SEGMENT_DISTANCE_MAX_CELL_ENTRIES = 1024;

/**
 * @param {object} options
 * @param {Float64Array|number[]} options.segments flat world [ax, ay, az, bx, by, bz, ...]
 * @param {number[]} options.thresholds ascending, 1..8
 * @param {Array} options.colors thresholds.length + 1 colours, the last for safe:
 *   [r, g, b] in 0..1, {r, g, b}, or one flat array of 3 per colour
 * @param {number} [options.minDistance=0]
 * @param {number} [options.gridCellSize] XY cell edge, m; default and minimum: the last
 *   threshold (default at least 1 m). Smaller cells mean fewer segments per lookup.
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
		gridCellSize,
		overlay = false,
	} = options;

	if (!segments || segments.length % 6 !== 0) {
		throw new Error('segment_distance: segments must be a flat array of 6 numbers per segment');
	}
	validateThresholds(thresholds);
	if (!Number.isFinite(minDistance) || minDistance < 0) {
		throw new Error('segment_distance: minDistance must be a finite number >= 0');
	}

	const n = thresholds.length;
	const thresholdUniform = new Float32Array(SEGMENT_DISTANCE_MAX_BANDS);
	thresholdUniform.set(thresholds);

	const colorUniform = new Float32Array(3 * (SEGMENT_DISTANCE_MAX_BANDS + 1));
	colorUniform.set(flattenColors(colors, n + 1));

	const segs = segments instanceof Float64Array ? segments : Float64Array.from(segments);
	const last = thresholds[n - 1];
	// At least the last threshold wide: a point's cell and its 8 neighbours
	// then list every segment that can put it inside a threshold.
	const cellSize = gridCellSize > 0 ? Math.max(gridCellSize, last) : Math.max(last, 1);
	const gpuGrid = buildSegmentGridTextures(segs, cellSize);
	if (gpuGrid.maxCellEntries > SEGMENT_DISTANCE_MAX_CELL_ENTRIES || gpuGrid.maxProbes > SEGMENT_DISTANCE_MAX_PROBES) {
		console.warn(`segment_distance: a grid cell holds ${gpuGrid.maxCellEntries} segments (shader reads ${SEGMENT_DISTANCE_MAX_CELL_ENTRIES}); pass a smaller gridCellSize`);
	}

	return {
		segments: segs,
		thresholds: Array.from(thresholds),
		thresholdUniform,
		colorUniform,
		minDistance,
		overlay: !!overlay,
		version,
		grid: segs.length > 0 ? new SegmentGrid(segs, cellSize) : null,
		gpuGrid,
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
