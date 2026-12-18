// Distance range from an axis-aligned box to a segment: every point in the
// box lies between lo and hi of the segment. Tighter than the bounding-sphere
// range [dc - h, dc + h], so more nodes resolve to one band.

import {pointSegmentDistanceSq} from './bands.js';

const SEARCH_STEPS = 24;

/**
 * @param {{min: number[], max: number[]}} box world AABB
 * @returns {{lo: number, hi: number}} m
 */
export function boxSegmentRange(box, segments, i) {
	return {lo: boxSegmentDistance(box, segments, i), hi: farthestCornerDistance(box, segments, i)};
}

/** Distance to a segment is convex, so its largest value over the box is at a corner. */
function farthestCornerDistance(box, segments, i) {
	let worst = 0;
	for (let c = 0;c < 8;c++) {
		const x = c & 1 ? box.max[0] : box.min[0];
		const y = c & 2 ? box.max[1] : box.min[1];
		const z = c & 4 ? box.max[2] : box.min[2];
		const d = pointSegmentDistanceSq(x, y, z, segments, i);
		if (d > worst) worst = d;
	}
	return Math.sqrt(worst);
}

/** Closest approach of the segment to the box: golden-section search on the convex distance along it. */
function boxSegmentDistance(box, segments, i) {
	const o = i * 6;
	const ax = segments[o], ay = segments[o + 1], az = segments[o + 2];
	const dx = segments[o + 3] - ax, dy = segments[o + 4] - ay, dz = segments[o + 5] - az;
	const at = (t) => pointBoxDistanceSq(ax + t * dx, ay + t * dy, az + t * dz, box);

	const ratio = (Math.sqrt(5) - 1) / 2;
	let lo = 0, hi = 1;
	let t1 = hi - ratio * (hi - lo), t2 = lo + ratio * (hi - lo);
	let f1 = at(t1), f2 = at(t2);
	for (let k = 0;k < SEARCH_STEPS;k++) {
		if (f1 <= f2) {
			hi = t2; t2 = t1; f2 = f1;
			t1 = hi - ratio * (hi - lo); f1 = at(t1);
		} else {
			lo = t1; t1 = t2; f1 = f2;
			t2 = lo + ratio * (hi - lo); f2 = at(t2);
		}
	}
	// The minimum lies in [lo, hi]; distance is 1-Lipschitz along the segment,
	// so it is at least the best sampled value less the bracket's length.
	const best = Math.min(f1, f2, at(0), at(1));
	const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
	const d = Math.sqrt(best) - (hi - lo) * length;
	return d > 0 ? d : 0;
}

function pointBoxDistanceSq(x, y, z, box) {
	const ex = x < box.min[0] ? box.min[0] - x : x > box.max[0] ? x - box.max[0] : 0;
	const ey = y < box.min[1] ? box.min[1] - y : y > box.max[1] ? y - box.max[1] : 0;
	const ez = z < box.min[2] ? box.min[2] - z : z > box.max[2] ? z - box.max[2] : 0;
	return ex * ex + ey * ey + ez * ez;
}
