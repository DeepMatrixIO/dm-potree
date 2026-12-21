// XY hash grid over the segments, for the shader's exact per-point lookup on
// nodes with more nearby segments than maxSegmentsPerNode (from da3be05d).
//
// Cells are at least the last threshold wide, so every segment within the
// last threshold of a point is listed in the point's cell or one of its 8
// neighbours. Z is not bucketed; the shader measures the real 3D distance.
// Cells sit in an open-addressing hash table: slot = (cx, cy, start, count),
// count 0 marks an empty slot; `start` indexes `indices`. Pure JS, no three.js.

/** Loop bounds compiled into the shader (pointcloud.vs). */
export const SEGMENT_DISTANCE_MAX_PROBES = 64;
export const SEGMENT_DISTANCE_MAX_CELL_ENTRIES = 1024;

/** Hash of a cell, matching the shader (uint maths, wraps mod 2^32). */
export function cellHash(cx, cy, mask) {
	return ((Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) >>> 0) & mask;
}

/**
 * @param {Float64Array} segments flat world [ax, ay, az, bx, by, bz, ...]
 * @param {number[]} origin world origin of the cell coordinates (the GPU segment frame)
 * @param {number} cellSize cell edge, m; must be >= the last threshold
 */
export function buildSegmentHashGrid(segments, origin, cellSize) {
	const inv = 1 / cellSize;
	const buckets = new Map();
	for (let i = 0;i < segments.length / 6;i++) {
		const o = 6 * i;
		const ax = segments[o] - origin[0], ay = segments[o + 1] - origin[1];
		const bx = segments[o + 3] - origin[0], by = segments[o + 4] - origin[1];
		const x1 = Math.floor(Math.max(ax, bx) * inv), y1 = Math.floor(Math.max(ay, by) * inv);
		for (let cx = Math.floor(Math.min(ax, bx) * inv);cx <= x1;cx++) {
			for (let cy = Math.floor(Math.min(ay, by) * inv);cy <= y1;cy++) {
				const key = `${cx},${cy}`;
				let bucket = buckets.get(key);
				if (!bucket) {
					bucket = {cx, cy, list: []};
					buckets.set(key, bucket);
				}
				bucket.list.push(i);
			}
		}
	}

	let size = 16; // at most half full
	while (size < buckets.size * 2) {
		size *= 2;
	}
	const hashMask = size - 1;
	const slots = new Float32Array(size * 4);
	const indices = [];
	let maxCellEntries = 0, maxProbes = 0;
	for (const {cx, cy, list} of buckets.values()) {
		let slot = cellHash(cx, cy, hashMask);
		let probes = 1;
		while (slots[slot * 4 + 3] > 0) {
			slot = (slot + 1) & hashMask;
			probes++;
		}
		slots.set([cx, cy, indices.length, list.length], slot * 4);
		indices.push(...list);
		maxCellEntries = Math.max(maxCellEntries, list.length);
		maxProbes = Math.max(maxProbes, probes);
	}
	if (maxCellEntries > SEGMENT_DISTANCE_MAX_CELL_ENTRIES || maxProbes > SEGMENT_DISTANCE_MAX_PROBES) {
		console.warn(`segment_distance: a grid cell holds ${maxCellEntries} segments (shader reads ${SEGMENT_DISTANCE_MAX_CELL_ENTRIES}); pass a smaller gridCellSize`);
	}
	return {cellSize, hashMask, slots, indices: Int32Array.from(indices), maxCellEntries, maxProbes};
}
