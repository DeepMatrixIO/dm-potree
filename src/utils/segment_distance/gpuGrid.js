// Packs segments and an XY grid over them into float texture data, so the
// shader can find a point's nearby segments itself (no per-node segment cap).
//
// - Segments: two RGBA texels each, (ax, ay, az, 0) (bx, by, bz, 0), relative
//   to `origin` so 32-bit floats stay precise at world (e.g. UTM) scale.
// - Cells: an open-addressing hash table, one RGBA texel per slot:
//   (cx, cy, start, count); count 0 marks an empty slot.
// - Indices: one segment index per texel (R), `count` of them from `start`.
//
// Cells are at least the last threshold wide, so every segment within the
// last threshold of a point is listed in the point's cell or one of its 8
// neighbours. Z is not bucketed; the shader measures the real 3D distance.
//
// Integers are stored in floats: exact below 2^24 (16.7 M), far above what a
// scene holds. Pure JS, no three.js.

/** Texture width in texels for all three textures. */
export const SEGMENT_GRID_TEX_WIDTH = 2048;

/** Hash of a cell, matching the shader (uint maths, wraps mod 2^32). */
export function cellHash(cx, cy, mask) {
	return ((Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) >>> 0) & mask;
}

/**
 * @param {Float64Array} segments flat world [ax, ay, az, bx, by, bz, ...]
 * @param {number} cellSize cell edge, m; must be >= the last threshold
 */
export function buildSegmentGridTextures(segments, cellSize) {
	const count = Math.floor(segments.length / 6);
	const W = SEGMENT_GRID_TEX_WIDTH;

	// Origin: the segments' minimum corner.
	let ox = Infinity, oy = Infinity, oz = Infinity;
	for (let i = 0;i < count * 6;i += 3) {
		if (segments[i] < ox) ox = segments[i];
		if (segments[i + 1] < oy) oy = segments[i + 1];
		if (segments[i + 2] < oz) oz = segments[i + 2];
	}
	if (count === 0) {
		ox = oy = oz = 0;
	}
	const origin = [ox, oy, oz];

	const segTexels = Math.max(1, count * 2);
	const segHeight = Math.ceil(segTexels / W);
	const segData = new Float32Array(W * segHeight * 4);
	for (let i = 0;i < count;i++) {
		const o = i * 6, t = i * 8;
		segData[t + 0] = segments[o] - ox;
		segData[t + 1] = segments[o + 1] - oy;
		segData[t + 2] = segments[o + 2] - oz;
		segData[t + 4] = segments[o + 3] - ox;
		segData[t + 5] = segments[o + 4] - oy;
		segData[t + 6] = segments[o + 5] - oz;
	}

	// Bucket segments by every cell their XY bounding box touches.
	const inv = 1 / cellSize;
	const buckets = new Map();
	for (let i = 0;i < count;i++) {
		const t = i * 8;
		const x0 = Math.floor(Math.min(segData[t], segData[t + 4]) * inv);
		const x1 = Math.floor(Math.max(segData[t], segData[t + 4]) * inv);
		const y0 = Math.floor(Math.min(segData[t + 1], segData[t + 5]) * inv);
		const y1 = Math.floor(Math.max(segData[t + 1], segData[t + 5]) * inv);
		for (let cx = x0;cx <= x1;cx++) {
			for (let cy = y0;cy <= y1;cy++) {
				const key = `${cx},${cy}`;
				let b = buckets.get(key);
				if (!b) {
					b = {cx, cy, list: []};
					buckets.set(key, b);
				}
				b.list.push(i);
			}
		}
	}

	// Hash table at most half full.
	let size = 16;
	while (size < buckets.size * 2) {
		size *= 2;
	}
	const mask = size - 1;
	const cellHeight = Math.ceil(size / W);
	const cellData = new Float32Array(W * cellHeight * 4);

	let totalIdx = 0;
	let maxCellEntries = 0;
	for (const b of buckets.values()) {
		totalIdx += b.list.length;
		if (b.list.length > maxCellEntries) maxCellEntries = b.list.length;
	}
	const idxHeight = Math.ceil(Math.max(1, totalIdx) / W);
	const idxData = new Float32Array(W * idxHeight * 4);

	let start = 0;
	let maxProbes = 0;
	for (const b of buckets.values()) {
		let slot = cellHash(b.cx, b.cy, mask);
		let probes = 1;
		while (cellData[slot * 4 + 3] > 0) {
			slot = (slot + 1) & mask;
			probes++;
		}
		if (probes > maxProbes) maxProbes = probes;
		cellData[slot * 4 + 0] = b.cx;
		cellData[slot * 4 + 1] = b.cy;
		cellData[slot * 4 + 2] = start;
		cellData[slot * 4 + 3] = b.list.length;
		for (let k = 0;k < b.list.length;k++) {
			idxData[(start + k) * 4] = b.list[k];
		}
		start += b.list.length;
	}

	return {
		origin,
		cellSize,
		hashMask: mask,
		segData, segHeight,
		cellData, cellHeight,
		idxData, idxHeight,
		numCells: buckets.size,
		maxCellEntries,
		maxProbes,
	};
}
