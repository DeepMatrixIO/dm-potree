// A uniform XY grid over 3D segments, used to find the segments that can be
// near an octree node without scanning them all. Z is ignored when bucketing,
// so a query returns a superset: callers measure the real 3D distance.

export class SegmentGrid {

	/**
	 * @param {Float64Array|number[]} segments flat [ax, ay, az, bx, by, bz, ...], world m
	 * @param {number} cellSize cell edge, m
	 */
	constructor(segments, cellSize) {
		this.segments = segments;
		this.count = Math.floor(segments.length / 6);
		this.cellSize = cellSize > 0 && Number.isFinite(cellSize) ? cellSize : 1;
		this.cells = new Map();
		this._stamp = new Uint32Array(this.count);
		this._query = 0;

		const inv = 1 / this.cellSize;
		for (let i = 0;i < this.count;i++) {
			const o = i * 6;
			const x0 = Math.floor(Math.min(segments[o], segments[o + 3]) * inv);
			const x1 = Math.floor(Math.max(segments[o], segments[o + 3]) * inv);
			const y0 = Math.floor(Math.min(segments[o + 1], segments[o + 4]) * inv);
			const y1 = Math.floor(Math.max(segments[o + 1], segments[o + 4]) * inv);
			for (let cx = x0;cx <= x1;cx++) {
				for (let cy = y0;cy <= y1;cy++) {
					const key = SegmentGrid.key(cx, cy);
					let bucket = this.cells.get(key);
					if (!bucket) {
						bucket = [];
						this.cells.set(key, bucket);
					}
					bucket.push(i);
				}
			}
		}
	}

	static key(cx, cy) {
		return `${cx},${cy}`;
	}

	/**
	 * Indices of segments whose XY bounding box may come within `radius` of
	 * (x, y). Falls back to every segment when the query covers more cells
	 * than the grid holds (a large node), where scanning is cheaper.
	 * @returns {number[]}
	 */
	query(x, y, radius) {
		const inv = 1 / this.cellSize;
		const x0 = Math.floor((x - radius) * inv), x1 = Math.floor((x + radius) * inv);
		const y0 = Math.floor((y - radius) * inv), y1 = Math.floor((y + radius) * inv);
		const numCells = (x1 - x0 + 1) * (y1 - y0 + 1);

		const out = [];
		if (!(numCells <= this.cells.size)) {
			for (let i = 0;i < this.count;i++) {
				out.push(i);
			}
			return out;
		}

		this._query = (this._query + 1) >>> 0;
		if (this._query === 0) {
			this._stamp.fill(0);
			this._query = 1;
		}
		const q = this._query;
		for (let cx = x0;cx <= x1;cx++) {
			for (let cy = y0;cy <= y1;cy++) {
				const bucket = this.cells.get(SegmentGrid.key(cx, cy));
				if (!bucket) {
					continue;
				}
				for (let k = 0;k < bucket.length;k++) {
					const i = bucket[k];
					if (this._stamp[i] !== q) {
						this._stamp[i] = q;
						out.push(i);
					}
				}
			}
		}
		return out;
	}
}
