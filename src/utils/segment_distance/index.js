// `segment_distance` colour mode: bands points by distance to 3D line segments.
// Generic: callers decide what the segments are and what the bands mean.

/** activeAttributeName that selects the mode (→ #define color_type_segment_distance). */
export const SEGMENT_DISTANCE_MODE = 'segment_distance';

export {
	SEGMENT_DISTANCE_MAX_BANDS,
	bandAt,
	bandOfDistance,
	bandOfDistanceSq,
	nearestDistanceSq,
	pointSegmentDistanceSq,
} from './bands.js';
export {SegmentGrid} from './SegmentGrid.js';
export {defaultSegmentDistanceResolver, resolveNodeSegments, resolveOctantBands} from './resolver.js';
export {
	SEGMENT_DISTANCE_CLASS_MASK_INTS,
	SEGMENT_DISTANCE_DEFAULT_MAX_SEGS,
	SEGMENT_DISTANCE_LIMIT_MAX_SEGS,
	classAllowed,
	classificationMask,
	createSegmentDistanceState,
	levelForSpacing,
} from './state.js';
export {createSegmentDistanceStats} from './stats.js';
export {SEGMENT_DISTANCE_MAX_CELL_ENTRIES, SEGMENT_DISTANCE_MAX_PROBES, buildSegmentHashGrid, cellHash} from './hashGrid.js';
