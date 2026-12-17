// Band rules for the `segment_distance` colour mode. Pure functions, no
// three.js: this is the CPU reference the shader branch must agree with.
//
// - Distance is from a point to the nearest segment, t clamped to [0, 1],
//   t = 0 for a zero-length segment. Squared distances are compared.
// - A segment closer than `minDistance` is skipped for that point.
// - Band = index of the first threshold with distance <= threshold, so a
//   distance exactly on a threshold goes to the more dangerous band. Past the
//   last threshold (or with no segment left) the band is `thresholds.length`,
//   the safe band.

/** Most thresholds the shader holds; colours hold one more (the safe band). */
export const SEGMENT_DISTANCE_MAX_BANDS = 8;

/** Squared distance from (px, py, pz) to segment `i` of a flat 6-per-segment array. */
export function pointSegmentDistanceSq(px, py, pz, segments, i) {
	const o = i * 6;
	const ax = segments[o], ay = segments[o + 1], az = segments[o + 2];
	const abx = segments[o + 3] - ax, aby = segments[o + 4] - ay, abz = segments[o + 5] - az;
	const apx = px - ax, apy = py - ay, apz = pz - az;
	const len2 = abx * abx + aby * aby + abz * abz;
	let t = 0;
	if (len2 > 0) {
		t = (apx * abx + apy * aby + apz * abz) / len2;
		t = t < 0 ? 0 : t > 1 ? 1 : t;
	}
	const dx = apx - t * abx, dy = apy - t * aby, dz = apz - t * abz;
	return dx * dx + dy * dy + dz * dz;
}

/** Band of a squared distance; `Infinity` (no segment) is safe. */
export function bandOfDistanceSq(distanceSq, thresholds) {
	for (let i = 0;i < thresholds.length;i++) {
		const t = thresholds[i];
		if (distanceSq <= t * t) {
			return i;
		}
	}
	return thresholds.length;
}

/** Band of a plain distance. */
export function bandOfDistance(distance, thresholds) {
	return bandOfDistanceSq(distance < 0 ? 0 : distance * distance, thresholds);
}

/**
 * Squared distance from a point to the nearest segment not closer than
 * `minDistance`, or Infinity when every segment is skipped.
 */
export function nearestDistanceSq(point, segments, minDistance = 0, indices = null) {
	const [px, py, pz] = point;
	const minSq = minDistance > 0 ? minDistance * minDistance : 0;
	const count = indices ? indices.length : Math.floor(segments.length / 6);
	let best = Infinity;
	for (let k = 0;k < count;k++) {
		const i = indices ? indices[k] : k;
		const d2 = pointSegmentDistanceSq(px, py, pz, segments, i);
		if (d2 < minSq) {
			continue;
		}
		if (d2 < best) {
			best = d2;
		}
	}
	return best;
}

/**
 * Band of one point: the CPU reference for `color_type_segment_distance`.
 * @param {ArrayLike<number>} point [x, y, z], same frame as `segments`
 * @param {ArrayLike<number>} segments flat [ax, ay, az, bx, by, bz, ...]
 * @param {ArrayLike<number>} thresholds ascending distances, m
 * @param {number} [minDistance=0] segments closer than this are skipped
 * @returns {number} 0 .. thresholds.length (safe)
 */
export function bandAt(point, segments, thresholds, minDistance = 0) {
	return bandOfDistanceSq(nearestDistanceSq(point, segments, minDistance), thresholds);
}

/** Throws unless `thresholds` are 1..8 finite, positive, ascending numbers. */
export function validateThresholds(thresholds) {
	if (!thresholds || thresholds.length < 1 || thresholds.length > SEGMENT_DISTANCE_MAX_BANDS) {
		throw new Error(`segment_distance: 1 to ${SEGMENT_DISTANCE_MAX_BANDS} thresholds are required`);
	}
	for (let i = 0;i < thresholds.length;i++) {
		const t = thresholds[i];
		if (!Number.isFinite(t) || t <= 0 || (i > 0 && t <= thresholds[i - 1])) {
			throw new Error('segment_distance: thresholds must be positive, finite and ascending');
		}
	}
}
