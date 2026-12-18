// Per-draw counters for the segment_distance mode, read from
// `material.segmentDistanceStats` to measure where its time goes.

export function createSegmentDistanceStats() {
	return {
		/** Nodes drawn with the mode on. */
		nodes: 0,
		/** Drawn nodes coloured whole by the CPU node check. */
		wholeNodes: 0,
		/** Drawn nodes measured per point in the shader. */
		perPointNodes: 0,
		/** Per-point nodes that had more nearby segments than maxSegmentsPerNode. */
		cappedNodes: 0,
		/** Nodes resolved in this draw (cache misses), and the time it took, ms. */
		resolvedNodes: 0,
		resolveMs: 0,
		/** Floats sent to the GPU for segments during this draw. */
		uploadedFloats: 0,
		/** Most segments measured by one node. */
		maxSegments: 0,
	};
}

export function resetSegmentDistanceStats(stats) {
	return Object.assign(stats || {}, createSegmentDistanceStats());
}

/** Counts one drawn node from its resolution (see resolveSegmentDistanceNode in PotreeRenderer). */
export function countSegmentDistanceNode(stats, resolved, uploadedFloats) {
	stats.nodes++;
	if (resolved.band >= 0) {
		stats.wholeNodes++;
	} else {
		stats.perPointNodes++;
	}
	if (resolved.capped) {
		stats.cappedNodes++;
	}
	if (resolved.count > stats.maxSegments) {
		stats.maxSegments = resolved.count;
	}
	stats.uploadedFloats += uploadedFloats;
}
