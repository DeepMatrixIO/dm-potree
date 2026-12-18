// Reduces the segment count, so big octree nodes stay within the shader's
// per-node segment limit. Consecutive segments that share an endpoint form a
// chain; each chain is simplified with Douglas-Peucker in 3D, so every input
// vertex stays within `tolerance` of the result and a measured distance moves
// by at most `tolerance`.

/**
 * @param {Float64Array} segments flat [ax, ay, az, bx, by, bz, ...]
 * @param {number} tolerance m; 0 returns the input unchanged
 * @returns {Float64Array}
 */
export function simplifySegments(segments, tolerance) {
	if (!(tolerance > 0) || segments.length === 0) {
		return segments;
	}
	const out = [];
	for (const chain of chains(segments)) {
		const keep = douglasPeucker(chain, tolerance * tolerance);
		for (let k = 1;k < keep.length;k++) {
			const a = keep[k - 1] * 3, b = keep[k] * 3;
			out.push(chain[a], chain[a + 1], chain[a + 2], chain[b], chain[b + 1], chain[b + 2]);
		}
	}
	return Float64Array.from(out);
}

/** Vertex lists ([x, y, z, ...]) of runs of segments where each starts at the previous end. */
function chains(segments) {
	const result = [];
	let current = null;
	for (let o = 0;o < segments.length;o += 6) {
		const continues = current !== null
			&& current[current.length - 3] === segments[o]
			&& current[current.length - 2] === segments[o + 1]
			&& current[current.length - 1] === segments[o + 2];
		if (!continues) {
			current = [segments[o], segments[o + 1], segments[o + 2]];
			result.push(current);
		}
		current.push(segments[o + 3], segments[o + 4], segments[o + 5]);
	}
	return result;
}

/** Indices of the vertices kept, first and last always. Iterative, so long chains cannot overflow the stack. */
function douglasPeucker(v, toleranceSq) {
	const n = v.length / 3;
	const keep = new Uint8Array(n);
	keep[0] = keep[n - 1] = 1;
	const stack = [[0, n - 1]];
	while (stack.length > 0) {
		const [first, last] = stack.pop();
		let worst = -1, worstSq = toleranceSq;
		for (let i = first + 1;i < last;i++) {
			const d = vertexToChordSq(v, i, first, last);
			if (d > worstSq) {
				worstSq = d;
				worst = i;
			}
		}
		if (worst >= 0) {
			keep[worst] = 1;
			stack.push([first, worst], [worst, last]);
		}
	}
	const indices = [];
	for (let i = 0;i < n;i++) {
		if (keep[i]) indices.push(i);
	}
	return indices;
}

function vertexToChordSq(v, i, a, b) {
	const ax = v[a * 3], ay = v[a * 3 + 1], az = v[a * 3 + 2];
	const dx = v[b * 3] - ax, dy = v[b * 3 + 1] - ay, dz = v[b * 3 + 2] - az;
	const px = v[i * 3] - ax, py = v[i * 3 + 1] - ay, pz = v[i * 3 + 2] - az;
	const len2 = dx * dx + dy * dy + dz * dz;
	let t = len2 > 0 ? (px * dx + py * dy + pz * dz) / len2 : 0;
	t = t < 0 ? 0 : t > 1 ? 1 : t;
	const ex = px - t * dx, ey = py - t * dy, ez = pz - t * dz;
	return ex * ex + ey * ey + ez * ez;
}
