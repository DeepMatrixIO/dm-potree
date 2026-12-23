#version 300 es
precision highp float;
precision highp int;

// #define max_clip_polygons 8

// #define max_clip_polygons 16
// #define max_clip_vertices 16
// #define max_clip_polygons 64
#define max_clip_vertices 64

// #ifndef max_clip_tetrahedrons
// #define max_clip_tetrahedrons 64
// #endif



#define PI 3.141592653589793

bool active_ = false;//
bool visible = true;//for a given cluster
vec3 highlightColor = vec3(1.0f, 0.92f, 0.0f); // currently not in use as volumes always have a color
vec3 assignedColor = vec3(1.0f, 0.0f, 0.0f); //not in use, as it is always overwritten for vox and polygon but not for logic , only colorize
vec3 olderColor = vec3(0.0f, 0.0f, 1.0f); //
vec3 activeColor = vec3(0.0f, 1.0f, 0.15f); // green

// line distance coloring variables
float minLineDistance = 100000.0f; //computed if points are within the box, should be set to inf or a large value
float currentLineDistance = -1.0f;




int lastClassification = -1;//assigned based on the last valid filter operation with points inside. Colorize extracts the attribute index or first index as assigned classification. If the uniform contains it, visible, otherwise not.
int currentClassification = -1;
bool clip = false;
	// bool showAll = false;//?????
	// bool showThis = false;//?????
bool grayscaleAnything = false;
bool grayscaleThis = true;
bool highlight = false;
bool colorize = false;
bool skip = false; // skip the rest of the filters, if one is not passed. Experimental
bool stopped = true;

in vec3 position;
in vec3 color;
in float intensity;
in float classification;
in float returnNumber;
in float numberOfReturns;
in float pointSourceID;
in vec4 indices;
in float spacing;
in float gpsTime;
in vec3 normal;
in float aExtra;
in float seg_cluster_id;

//multiple attributes are packed here and accessed by index
// #if defined(num_filter_packed_attributes)	 && num_filter_packed_attributes > 0
in vec4 filterPackedAttributes;
// #endif

// in float filterAttribute[3];//Filtering  Attributes Indexed by number from browser side. Total number limited by webgl to 16, so trying with 3

uniform mat4 modelMatrix;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform mat4 uViewInv;

uniform float uScreenWidth;
uniform float uScreenHeight;
uniform float fov;
uniform float near;
uniform float far;

uniform bool uDebug;

uniform bool uUseOrthographicCamera;
uniform float uOrthoWidth;
uniform float uOrthoHeight;

#define FILTER_STOP 0
#define FILTER_BOXVOLUME 1
#define FILTER_SPHEREVOLUME 2 //just added

#define FILTER_TETRAHEDRALBOXVOLUME 3 //just added

#define FILTER_POLYGON 4

#define FILTER_TETCOLLECTIONVOLUME 5  //just added

#define FILTER_LINEBOXVOLUME 6//newer method on boxes but different rendering options and added distance function test. Requires info encoded


#define FILTER_LOGIC 10

#define FILTER_RENDER 11//added to migrate colorize as well



#define FILTER_NONE 255

#define CLIPTASK_NONE 0
#define CLIPTASK_HIGHLIGHT 1
#define CLIPTASK_SHOW_INSIDE 2
#define CLIPTASK_SHOW_OUTSIDE 3
#define CLIPTASK_GRAYSCALE 4
#define CLIPTASK_ACTIVE 5
// #define CLIPTASK_COLORIZE 6

#define CLIPMETHOD_INSIDE_ANY 0
#define CLIPMETHOD_INSIDE_ALL 1

#define OP_EQUALS_CONST 0
#define OP_EQUALS_ATTRIBUTE 1

#define OP_LESS_THAN_CONST 2
#define OP_LESS_THAN_ATTRIBUTE 3
#define OP_LESS_THAN_EQ_CONST 4
#define OP_LESS_THAN_EQ_ATTRIBUTE 5
#define OP_GREATER_THAN_CONST 6
#define OP_GREATER_THAN_ATTRIBUTE 7
#define OP_GREATER_THAN_EQ_CONST 8
#define OP_GREATER_THAN_EQ_ATTRIBUTE 9

#define OP_RANGE_INCINC 10
#define OP_RANGE_EXCINC 11
#define OP_RANGE_INCEXC 12

#define OP_RANGE_EXCEXC 13

#define OP_IN 14  // WORKS
#define OP_OUT 15 // SOMEHOW NOT WORKING

#define OP_DISTINCT_CONST 16
#define OP_DISTINCT_ATTRIBUTE 17

#define OP_OUTSIDE_RANGE_INCINC 18
#define OP_OUTSIDE_RANGE_INCEXC 19
#define OP_OUTSIDE_RANGE_EXCINC 20
#define OP_OUTSIDE_RANGE_EXCEXC 21

#define OP_AND 22
#define OP_OR 23
#define OP_NOT 24
#define OP_XOR 25

#define OP_COLORIZE 100// sets global color and returns true
#define OP_DISTANCE_MAP 101// sets global color and returns true, applies for box volumes as they have the line info.
#define OP_CAPSULE_DISTANCE 102// perform and OP_DISTANCE_MAP like behavior for capsule volumes

#define OP_STOP 254
#define OP_ALL 255

uniform int clipTask;
uniform int clipMethod;

#if defined(num_clipboxes) && num_clipboxes > 0
uniform mat4 clipBoxes[num_clipboxes];
uniform vec3 boxColors[num_clipboxes];
uniform int clipTasks[num_clipboxes];
#endif

#if defined(num_clipprofileboxes) && num_clipprofileboxes > 0
uniform mat4 clipProfileBoxes[num_clipprofileboxes];
uniform vec3 boxProfileColors[num_clipprofileboxes];
uniform int clipProfileTasks[num_clipprofileboxes];
#endif

// distance rendering requires a position and an array of min max ranges
#if defined(distance_to_point) && defined(num_ranges) && num_ranges > 0
uniform float positionRef[3];
uniform float rangeValues[num_ranges]; // uniform mat4 clipBoxes[num_clipboxes];

// textures leave for the moment, using selected range
#endif

#if defined(draw_isolines)

uniform float isoValues[3];
uniform float isoColorA[3];
uniform float isoColorB[3];
// textures left for the moment, using selected range
#endif

// added to make difference between the min max  color ramp range and values subset
//   minValue = colorRampBegin <= minVisibleColor <= maxVisibleColor, maxValue = colorRampEnd
#if defined(custom_range)
uniform float visibleRange[2];		 // visible min max values. They should be within uExtraRange
// uniform float maxRange[2];			 // sets the min max range for the gradient texture
uniform float allVisible[2];		 // points below or above visibleRange min max, should be rendered or not
//custom colors used  for non Visible
uniform float nonVisibleColorMin[3]; // color for values below visibleRange min. Used if allVisible[0] min is set true
uniform float nonVisibleColorMax[3]; // color for values above visibleRange max. Used if allVisible[1] max is set to true
//mode for the non visible color: 0 = fixed color (nonVisibleColorMin/Max), 1 = rgba, 2 = classification
uniform float nonVisibleColorMode[1];
vec3 resolveNonVisibleColor(vec3 fixedColor); // fwd decl, defined after getClassification()

#endif

#if defined(num_clusteredpointsegments) && num_clusteredpointsegments > 0
uniform float clusteredpointsegments[num_clusteredpointsegments];
uniform int segmentClipTasks[num_clusteredpointsegments];
uniform float segmentClassifications[num_clusteredpointsegments];
uniform bool selectedStates[num_clusteredpointsegments];
uniform bool activeStates[num_clusteredpointsegments];
uniform bool visibleStates[num_clusteredpointsegments];
#endif

#if defined(num_clipspheres) && num_clipspheres > 0
uniform mat4 uClipSpheres[num_clipspheres];
#endif


#if defined(num_clipTetrahedralBoxes) && num_clipTetrahedralBoxes > 0
uniform vec3 uClipTetrahedralBoxes[num_clipTetrahedralBoxes * 24];
#if defined(max_clip_tet_volumes) && max_clip_tet_volumes > 0
uniform int uClipTetVolumeBoxCounts[max_clip_tet_volumes];
#endif
#endif



#if defined(num_clippolygons) && num_clippolygons > 0
uniform int uClipPolygonVCount[num_clippolygons]; // number of vertices for a given polygon
// uniform vec3 uClipPolygonVertices[num_clippolygons * 8];//flattened array of vertices
// uniform vec3 uClipPolygonVertices[num_clippolygons * max_clip_polygons]; // flattened array of vertices, but is not max_clip_polygons
uniform vec3 uClipPolygonVertices[num_clippolygons * max_clip_vertices]; // flattened array of vertices, but is not max_clip_polygons
uniform mat4 uClipPolygonWVP[num_clippolygons];							 // flattened matrices world projected matrices
uniform vec3 uClipPolygonColor[num_clippolygons];						 // flattened matrices world projected matrices

#endif

// list of dynamic filters for selection clips box or polygon
#if defined(mixed_volumes) && mixed_volumes > 0 && defined(num_mixed_volumes) && num_mixed_volumes > 0
//&& defined(num_op_attributes)  && num_op_attributes > 0 && defined(num_filters) && num_filters > 0 && defined(num_filter_values) && num_filter_values > 0

uniform int uMixedVolumes[num_mixed_volumes]; // number of attributes used for filtering

// calls doFiltering
#endif

///////////////////////////////////////// logical filters
#if defined(num_logical_filters) && num_logical_filters > 0
uniform int uFilterList[num_logical_filters * 5]; // list of filters encoded with indices
// uniform int  uFilterAttributes[num_filter_attributes];//attribute values are packed and indexed for filters
#endif

#if defined(num_float_values) && num_float_values > 0
uniform float uFloatFilterValues[num_float_values];
#endif

#if defined(num_int_values) && num_int_values > 0
uniform int uIntegerFilterValues[num_int_values];
#endif

#if defined(mixed_filters) && mixed_filters > 0 // means something is commited to filtering
uniform int uMixedFilters[mixed_filters];		// list of filters encoded with indices, extra variables are checked independently
// uniform int  uFilterAttributes[num_filter_attributes];//attribute values are packed and indexed for filters, so they are indices
#endif

#if defined(visible_classes) && visible_classes > 0 // an array of visible classes 0 or 1
uniform int uVisibleClasses[visible_classes];

#endif

#if defined(num_line_distance_filters) && num_line_distance_filters > 0
uniform sampler2D uLineDistanceTexture; // R32F DataTexture holding packed float arrays (ranges, colors, line vertices)
uniform int uLineDistanceTexWidth;
uniform int uLineDistanceRenderersCount;
// uniform int uLineDistanceRenderers[num_line_distance_filters * 4]; // [operator, numVertices, floatOffset, numRanges]

float fetchLineDistanceFloat(int idx) {
	int x = idx % uLineDistanceTexWidth;
	int y = idx / uLineDistanceTexWidth;
	return texelFetch(uLineDistanceTexture, ivec2(x, y), 0).r;
}
#endif

// segment_distance colour mode: band by distance to 3D segments.
// Segments sit in a data texture relative to a corridor origin; each node
// passes its node-local → segment-frame matrix, so 32-bit floats only hold
// corridor-sized values. uDistNodeBand >= 0 colours the whole node
// (the CPU node check settled it); -1 measures each point.
// Rules match bandAt() in src/utils/segment_distance/bands.js.
// segment_distance_overlay: keep the active colour mode and recolour only
// points inside a threshold (see the end of getColor()).
#if defined(color_type_segment_distance) || defined(segment_distance_overlay)
#define SEGMENT_DISTANCE_MAX_BANDS 8
#define SEGMENT_DISTANCE_TEXTURE_WIDTH 1024
uniform float uSegDistThresholds[SEGMENT_DISTANCE_MAX_BANDS];
uniform int uSegDistThresholdCount;
uniform vec3 uSegDistColors[SEGMENT_DISTANCE_MAX_BANDS + 1];
uniform float uSegDistMinDistance;
// Classification filter: when uSegDistClassFilter is 1, only points whose
// class bit is set in uSegDistClassMask (32 codes per int) are banded; the
// rest are safe. Matches classAllowed() in src/utils/segment_distance/state.js.
uniform int uSegDistClassFilter;
uniform int uSegDistClassMask[8];
// Segments and per-node index lists: layout in src/utils/segment_distance/gpu.js.
uniform highp sampler2D uSegDistTexture;
uniform mat4 uSegDistNodeToSegment;
uniform vec3 uSegDistNodeCenter; // in the segment frame
uniform int uSegDistOctantBands[8]; // per octant of the node box: a band, or -1 to measure
uniform vec3 uSegDistBoxMid; // octant split point, in the segment frame
uniform int uSegDistIndexTexel;
uniform int uSegDistSegmentCount; // -1: look each point up in the hash grid
uniform int uDistNodeBand;
// Hash grid for nodes over maxSegmentsPerNode (src/utils/segment_distance/hashGrid.js).
#define SEGMENT_DISTANCE_MAX_PROBES 64
#define SEGMENT_DISTANCE_MAX_CELL_ENTRIES 1024
uniform float uSegDistCellSize;
uniform int uSegDistHashMask;
uniform int uSegDistGridSlotTexel;
uniform int uSegDistGridIndexTexel;

vec4 segmentDistanceTexel(int t) {
	return texelFetch(uSegDistTexture, ivec2(t % SEGMENT_DISTANCE_TEXTURE_WIDTH, t / SEGMENT_DISTANCE_TEXTURE_WIDTH), 0);
}

float segmentDistanceSq(vec3 p, vec3 a, vec3 b) {
	vec3 ab = b - a;
	float len2 = dot(ab, ab);
	float t = len2 > 0.0f ? clamp(dot(p - a, ab) / len2, 0.0f, 1.0f) : 0.0f;
	vec3 d = p - (a + t * ab);
	return dot(d, d);
}

// Each returns the squared distance to the nearest segment not closer than
// minDistance, or -1 if none; they stop early once it is within bandZeroSq.

// The node's list, nearest first: past an entry whose centre distance minus
// |p - centre| reaches the best so far, no later segment can be closer.
float segmentDistanceListBestSq(vec3 p, float minSq, float bandZeroSq) {
	float best = -1.0f;
	float fromCenter = distance(p, uSegDistNodeCenter);
	vec4 entries = vec4(0.0f);
	for(int i = 0; i < uSegDistSegmentCount; i++) {
		if((i & 1) == 0) {
			entries = segmentDistanceTexel(uSegDistIndexTexel + (i >> 1));
		}
		vec2 entry = (i & 1) == 0 ? entries.xy : entries.zw; // (segment index, distance from the node centre)
		if(best >= 0.0f && entry.y - fromCenter >= sqrt(best) + 1e-3f) { // 1 mm: float32 slack
			break;
		}
		int s = int(entry.x);
		float d2 = segmentDistanceSq(p, segmentDistanceTexel(2 * s).xyz, segmentDistanceTexel(2 * s + 1).xyz);
		if(d2 < minSq) {
			continue; // closer than minDistance: skipped for this point
		}
		if(best < 0.0f || d2 < best) {
			best = d2;
		}
		if(best <= bandZeroSq) {
			return best;
		}
	}
	return best;
}

// The point's XY cell and its 8 neighbours: exact, as cells are at least the last threshold wide.
float segmentDistanceGridBestSq(vec3 p, float minSq, float bandZeroSq) {
	float best = -1.0f;
	ivec2 c0 = ivec2(floor(p.xy / uSegDistCellSize));
	uint mask = uint(uSegDistHashMask);
	for(int dy = -1; dy <= 1; dy++) {
		for(int dx = -1; dx <= 1; dx++) {
			ivec2 c = c0 + ivec2(dx, dy);
			uint h = ((uint(c.x) * 73856093u) ^ (uint(c.y) * 19349663u)) & mask;
			for(int probe = 0; probe < SEGMENT_DISTANCE_MAX_PROBES; probe++) {
				vec4 slot = segmentDistanceTexel(uSegDistGridSlotTexel + int(h)); // (cx, cy, start, count)
				if(slot.w <= 0.0f) {
					break; // empty slot: no segment in this cell
				}
				if(int(slot.x) == c.x && int(slot.y) == c.y) {
					int start = int(slot.z);
					int count = int(slot.w);
					for(int k = 0; k < SEGMENT_DISTANCE_MAX_CELL_ENTRIES; k++) {
						if(k >= count) {
							break;
						}
						int e = start + k;
						int s = int(segmentDistanceTexel(uSegDistGridIndexTexel + (e >> 2))[e & 3]);
						float d2 = segmentDistanceSq(p, segmentDistanceTexel(2 * s).xyz, segmentDistanceTexel(2 * s + 1).xyz);
						if(d2 < minSq) {
							continue;
						}
						if(best < 0.0f || d2 < best) {
							best = d2;
						}
						if(best <= bandZeroSq) {
							return best;
						}
					}
					break;
				}
				h = (h + 1u) & mask;
			}
		}
	}
	return best;
}

bool segmentDistanceClassAllowed() {
	if(uSegDistClassFilter == 0) {
		return true;
	}
	int c = int(classification + 0.5f);
	if(c < 0 || c > 255) {
		return false;
	}
	return ((uSegDistClassMask[c >> 5] >> (c & 31)) & 1) == 1;
}

int computeSegmentDistanceBand() {
	// Checked first: a node-wide band still leaves other classes untouched.
	if(!segmentDistanceClassAllowed()) {
		return uSegDistThresholdCount;
	}
	if(uDistNodeBand >= 0) {
		return uDistNodeBand;
	}
	vec3 p = (uSegDistNodeToSegment * vec4(position, 1.0f)).xyz;
	bvec3 upper = greaterThanEqual(p, uSegDistBoxMid);
	int octantBand = uSegDistOctantBands[int(upper.x) + 2 * int(upper.y) + 4 * int(upper.z)];
	if(octantBand >= 0) {
		return octantBand;
	}
	float minSq = uSegDistMinDistance * uSegDistMinDistance;
	// Within the first threshold is already the most dangerous band: stop there.
	float bandZeroSq = uSegDistThresholdCount > 0 ? uSegDistThresholds[0] * uSegDistThresholds[0] : -1.0f;
	float best = uSegDistSegmentCount < 0
		? segmentDistanceGridBestSq(p, minSq, bandZeroSq)
		: segmentDistanceListBestSq(p, minSq, bandZeroSq);
	if(best < 0.0f) {
		return uSegDistThresholdCount;
	}
	for(int i = 0; i < SEGMENT_DISTANCE_MAX_BANDS; i++) {
		if(i >= uSegDistThresholdCount) {
			break;
		}
		float t = uSegDistThresholds[i];
		if(best <= t * t) {
			return i; // on a threshold: the more dangerous band
		}
	}
	return uSegDistThresholdCount;
}

uniform float uSegDistMaxPointSize; // px; 0 = no cap
// This vertex's band once getColor() has measured it; -1 before.
int segmentDistanceBand = -1;

int getSegmentDistanceBand() {
	segmentDistanceBand = computeSegmentDistanceBand();
	return segmentDistanceBand;
}

vec3 getSegmentDistanceColor() {
	return uSegDistColors[getSegmentDistanceBand()];
}
#endif

uniform float size;
uniform float minSize;
uniform float maxSize;

uniform float uPCIndex;
uniform float uOctreeSpacing;
uniform float uNodeSpacing;
uniform float uOctreeSize;
uniform vec3 uBBSize;
uniform float uLevel;
uniform float uVNStart;
uniform bool uIsLeafNode;

uniform vec3 uColor;
uniform float uOpacity;

uniform vec2 elevationRange;
uniform vec2 intensityRange;

uniform vec2 uFilterReturnNumberRange;
uniform vec2 uFilterNumberOfReturnsRange;
uniform vec2 uFilterPointSourceIDClipRange;
uniform vec2 uFilterGPSTimeClipRange;
uniform float uGpsScale;
uniform float uGpsOffset;

uniform vec2 uNormalizedGpsBufferRange;

uniform vec3 uIntensity_gbc;//gamma, brightness, contrast, defaulted at [1,0,0]
uniform vec3 uRGB_gbc;
uniform vec3 uExtra_gbc;

uniform float uTransition;
uniform float wRGB;
uniform float wIntensity;
uniform float wElevation;
uniform float wClassification;
uniform float wReturnNumber;
uniform float wSourceID;

uniform vec2 uExtraNormalizedRange;
uniform vec2 uExtraRange;
uniform float uExtraScale;
uniform float uExtraOffset;

uniform vec3 uShadowColor;

uniform sampler2D visibleNodes;
uniform sampler2D gradient;
uniform sampler2D classificationLUT;

#if defined(color_type_matcap)
uniform sampler2D matcapTextureUniform;
#endif
uniform bool backfaceCulling;

#if defined(num_shadowmaps) && num_shadowmaps > 0
uniform sampler2D uShadowMap[num_shadowmaps];
uniform mat4 uShadowWorldView[num_shadowmaps];
uniform mat4 uShadowProj[num_shadowmaps];
#endif

out vec3 vColor;
out float vLogDepth;
out vec3 vViewPosition;
out float vRadius;
out float vPointSize;
// out to ignorecolor by making transparent

// out float vOpacity;
flat out int isVisible;

float roundDeprecated(float number) {
	return floor(number + 0.5f);
}

//
//    ###    ########     ###    ########  ######## #### ##     ## ########     ######  #### ######## ########  ######
//   ## ##   ##     ##   ## ##   ##     ##    ##     ##  ##     ## ##          ##    ##  ##       ##  ##       ##    ##
//  ##   ##  ##     ##  ##   ##  ##     ##    ##     ##  ##     ## ##          ##        ##      ##   ##       ##
// ##     ## ##     ## ##     ## ########     ##     ##  ##     ## ######       ######   ##     ##    ######    ######
// ######### ##     ## ######### ##           ##     ##   ##   ##  ##                ##  ##    ##     ##             ##
// ##     ## ##     ## ##     ## ##           ##     ##    ## ##   ##          ##    ##  ##   ##      ##       ##    ##
// ##     ## ########  ##     ## ##           ##    ####    ###    ########     ######  #### ######## ########  ######
//

// ---------------------
// OCTREE
// ---------------------

#if (defined(adaptive_point_size) || defined(color_type_level_of_detail)) && defined(tree_type_octree)
/**
 * number of 1-bits up to inclusive index position
 * number is treated as if it were an integer in the range 0-255
 *
 */
int numberOfOnes(int number, int index) {
	int numOnes = 0;
	int tmp = 128;
	for(int i = 7; i >= 0; i--) {

		if(number >= tmp) {
			number = number - tmp;

			if(i <= index) {
				numOnes++;
			}
		}

		tmp = tmp / 2;
	}

	return numOnes;
}

/**
 * checks whether the bit at index is 1
 * number is treated as if it were an integer in the range 0-255
 *
 */
bool isBitSet(int number, int index) {

	// weird multi else if due to lack of proper array, int and bitwise support in WebGL 1.0
	int powi = 1;
	if(index == 0) {
		powi = 1;
	} else if(index == 1) {
		powi = 2;
	} else if(index == 2) {
		powi = 4;
	} else if(index == 3) {
		powi = 8;
	} else if(index == 4) {
		powi = 16;
	} else if(index == 5) {
		powi = 32;
	} else if(index == 6) {
		powi = 64;
	} else if(index == 7) {
		powi = 128;
	} else {
		return false;
	}

	int ndp = number / powi;

	return mod(float(ndp), 2.0f) != 0.0f;
}

/**
 * find the LOD at the point position
 */
float getLOD() {

	vec3 offset = vec3(0.0f, 0.0f, 0.0f);
	int iOffset = int(uVNStart);
	float depth = uLevel;
	for(float i = 0.0f; i <= 30.0f; i++) {
		float nodeSizeAtLevel = uOctreeSize / pow(2.0f, i + uLevel + 0.0f);

		vec3 index3d = (position - offset) / nodeSizeAtLevel;
		index3d = floor(index3d + 0.5f);
		int index = int(round(4.0f * index3d.x + 2.0f * index3d.y + index3d.z));

		// vec4 value = texture(visibleNodes, vec2(iOffset / 2048.0, 0.0));
		vec4 value = texture(visibleNodes, vec2(float(iOffset) / 2048.0f, 0.0f)); // cannot operate on different typesww
		int mask = int(round(value.r * 255.0f));

		if(isBitSet(mask, index)) {
			// there are more visible child nodes at this position
			int advanceG = int(round(value.g * 255.0f)) * 256;
			int advanceB = int(round(value.b * 255.0f));
			int advanceChild = numberOfOnes(mask, index - 1);
			int advance = advanceG + advanceB + advanceChild;

			iOffset = iOffset + advance;

			depth++;
		} else {
			// no more visible child nodes at this position
			// return value.a * 255.0;

			float lodOffset = (255.0f * value.a) / 10.0f - 10.0f;

			return depth + lodOffset;
		}

		offset = offset + (vec3(1.0f, 1.0f, 1.0f) * nodeSizeAtLevel * 0.5f) * index3d;
	}

	return depth;
}

float getSpacing() {
	vec3 offset = vec3(0.0f, 0.0f, 0.0f);
	int iOffset = int(uVNStart);
	float depth = uLevel;
	float spacing = uNodeSpacing;
	for(float i = 0.0f; i <= 30.0f; i++) {
		float nodeSizeAtLevel = uOctreeSize / pow(2.0f, i + uLevel + 0.0f);

		vec3 index3d = (position - offset) / nodeSizeAtLevel;
		index3d = floor(index3d + 0.5f);
		int index = int(round(4.0f * index3d.x + 2.0f * index3d.y + index3d.z));

		// vec4 value = texture(visibleNodes, vec2(float(iOffset) / 2048.0, 0.0));
		vec4 value = texture(visibleNodes, vec2(float(iOffset) / 2048.0f, 0.0f));
		int mask = int(round(value.r * 255.0f));
		float spacingFactor = value.a;

		if(i > 0.0f) {
			spacing = spacing / (255.0f * spacingFactor);
		}

		if(isBitSet(mask, index)) {
			// there are more visible child nodes at this position
			int advanceG = int(round(value.g * 255.0f)) * 256;
			int advanceB = int(round(value.b * 255.0f));
			int advanceChild = numberOfOnes(mask, index - 1);
			int advance = advanceG + advanceB + advanceChild;

			iOffset = iOffset + advance;

			// spacing = spacing / (255.0 * spacingFactor);
			// spacing = spacing / 3.0;

			depth++;
		} else {
			// no more visible child nodes at this position
			return spacing;
		}

		offset = offset + (vec3(1.0f, 1.0f, 1.0f) * nodeSizeAtLevel * 0.5f) * index3d;
	}

	return spacing;
}

float getPointSizeAttenuation() {
	return pow(2.0f, getLOD());
}

#endif

// ---------------------
// KD-TREE
// ---------------------

#if (defined(adaptive_point_size) || defined(color_type_level_of_detail)) && defined(tree_type_kdtree)

float getLOD() {
	vec3 offset = vec3(0.0f, 0.0f, 0.0f);
	float iOffset = 0.0f;
	float depth = 0.0f;

	vec3 size = uBBSize;
	vec3 pos = position;

	for(float i = 0.0f; i <= 1000.0f; i++) {

		vec4 value = texture(visibleNodes, vec2(float(iOffset) / 2048.0f, 0.0f));

		int children = int(value.r * 255.0f);
		float next = value.g * 255.0f;
		int split = int(value.b * 255.0f);

		if(next == 0.0f) {
			return depth;
		}

		vec3 splitv = vec3(0.0f, 0.0f, 0.0f);
		if(split == 1) {
			splitv.x = 1.0f;
		} else if(split == 2) {
			splitv.y = 1.0f;
		} else if(split == 4) {
			splitv.z = 1.0f;
		}

		iOffset = iOffset + next;

		float factor = length(pos * splitv / size);
		if(factor < 0.5f) {
			// left
			if(children == 0 || children == 2) {
				return depth;
			}
		} else {
			// right
			pos = pos - size * splitv * 0.5f;
			if(children == 0 || children == 1) {
				return depth;
			}
			if(children == 3) {
				iOffset = iOffset + 1.0f;
			}
		}
		size = size * ((1.0f - (splitv + 1.0f) / 2.0f) + 0.5f);

		depth++;
	}

	return depth;
}

float getPointSizeAttenuation() {
	return 0.5f * pow(1.3f, getLOD());
}

#endif

//
//    ###    ######## ######## ########  #### ########  ##     ## ######## ########  ######
//   ## ##      ##       ##    ##     ##  ##  ##     ## ##     ##    ##    ##       ##    ##
//  ##   ##     ##       ##    ##     ##  ##  ##     ## ##     ##    ##    ##       ##
// ##     ##    ##       ##    ########   ##  ########  ##     ##    ##    ######    ######
// #########    ##       ##    ##   ##    ##  ##     ## ##     ##    ##    ##             ##
// ##     ##    ##       ##    ##    ##   ##  ##     ## ##     ##    ##    ##       ##    ##
// ##     ##    ##       ##    ##     ## #### ########   #######     ##    ########  ######
//

// formula adapted from: http://www.dfstudios.co.uk/articles/programming/image-programming-algorithms/image-processing-algorithms-part-5-contrast-adjustment/
float getContrastFactor(float contrast) {
	return (1.0158730158730156f * (contrast + 1.0f)) / (1.0158730158730156f - contrast);
}

vec3 getRGB() {
	vec3 rgb = color;

	rgb = pow(rgb, vec3(uRGB_gbc.x));
	rgb = rgb + uRGB_gbc.y;
	rgb = (rgb - 0.5f) * getContrastFactor(uRGB_gbc.z) + 0.5f;
	rgb = clamp(rgb, 0.0f, 1.0f);

	return rgb;
}

//careful on the return types or it gets undetected
#if defined(custom_range) && custom_range > 0
vec3 customIntensity() {

	vec3 color;
	bool none = true;

	float w = intensity;

	if(w > visibleRange[1]) {
		w = visibleRange[1];//clamp
		if(allVisible[1] == 0.0f) {
			isVisible = 0;
		}
		// vOpacity=0.0;//set somewhere else
		color = resolveNonVisibleColor(vec3(nonVisibleColorMax[0], nonVisibleColorMax[1], nonVisibleColorMax[2]));
		return color;
	}

	if(w < visibleRange[0]) {
		w = visibleRange[0];
		if(allVisible[0] == 0.0f) {
			isVisible = 0;
		}

		// color = vec3(allVisible[0], allVisible[1], allVisible[2]);
		// vOpacity=0.0;//set somewhere else
		color = resolveNonVisibleColor(vec3(nonVisibleColorMin[0], nonVisibleColorMin[1], nonVisibleColorMin[2]));

		// return vec3(0.0, 0.0, 0.0);
		// color = vec3(0.0, 0.0, 0.0);
		// none=false;
		// return color;
		return color;
	}
	//override w
	w = (intensity - intensityRange.x) / (intensityRange.y - intensityRange.x);//normalize
	w = pow(w, uIntensity_gbc.x);//scale value to a given exponent
	w = w + uIntensity_gbc.y;
	w = (w - 0.5f) * getContrastFactor(uIntensity_gbc.z) + 0.5f;
	w = clamp(w, 0.0f, 1.0f);

	// return w;
	color = texture(gradient, vec2(w, 1.0f - w)).rgb;
	return color;

}

#endif

//returns w but
float getIntensity() {

	float w = (intensity - intensityRange.x) / (intensityRange.y - intensityRange.x);//normalize
	w = pow(w, uIntensity_gbc.x);//scale value to a given exponent
	w = w + uIntensity_gbc.y;
	w = (w - 0.5f) * getContrastFactor(uIntensity_gbc.z) + 0.5f;
	w = clamp(w, 0.0f, 1.0f);
	return w;
}
vec3 getGpsTime() {

	float w = (gpsTime + uGpsOffset) * uGpsScale;

	vec3 c = texture(gradient, vec2(w, 1.0f - w)).rgb;

	// vec2 r = uNormalizedGpsBufferRange;
	// float w = gpsTime * (r.y - r.x) + r.x;
	// w = clamp(w, 0.0, 1.0);
	// vec3 c = texture(gradient, vec2(w,1.0-w)).rgb;

	return c;
}

vec3 getElevation() {
	vec4 world = modelMatrix * vec4(position, 1.0f);

#if defined(custom_range) && custom_range > 0
	vec3 color;
	//work on visible range
	float val = world.z;
	if(val > visibleRange[1]) {
		if(allVisible[1] == 0.0f) {
			isVisible = 0;
		}
		// vOpacity=0.0;//set somewhere else
		color = resolveNonVisibleColor(vec3(nonVisibleColorMax[0], nonVisibleColorMax[1], nonVisibleColorMax[2]));
		return color;
	}
	if(val < visibleRange[0]) {
		if(allVisible[0] == 0.0f) {
			isVisible = 0;
		}
		// vOpacity=0.0;//set somewhere else
		color = resolveNonVisibleColor(vec3(nonVisibleColorMin[0], nonVisibleColorMin[1], nonVisibleColorMin[2]));
		return color;
	}
	// w = (world.z - visibleRange[0]) / (elevationRange[1] - elevationRange[0]);//value is scaled to range
	// cElevation = texture(gradient, vec2(w, 1.0f - w)).rgb;

	// return cElevation;
#endif

	// vec3 iso = vec3(0.0, 0.0, 0.0);
	// override the color at a given heights and tolerance
#if defined(draw_isolines) && draw_isolines > 0
	//	cElevation=isolinesRendering(cElevation).xyz;//considers only z position
	// vec4 worldPosition = modelMatrix * vec4(position, 1.0);
	float ppos = world.z;
	// vec3 color=vec3(0.0, 0.0, 0.0);
	bool none = true;
	if(abs(mod(ppos, isoValues[1])) < isoValues[2]) {
		cElevation = vec3(isoColorB[0], isoColorB[1], isoColorB[2]);
		// color = vec3(0.0, 1.0, 0.0);
		// none=false;
	}
	if(abs(mod(ppos, isoValues[0])) < isoValues[2]) {
		// color = vec3(1.0, 0.0, 0.0);
		cElevation = vec3(isoColorA[0], isoColorA[1], isoColorA[2]);
	}

#endif

	float w = (world.z - elevationRange.x) / (elevationRange.y - elevationRange.x);//value is scaled to range
	vec3 cElevation = texture(gradient, vec2(w, 1.0f - w)).rgb;
	return cElevation;
}

vec4 getClassification() {
	vec2 uv = vec2(classification / 255.0f, 0.5f);

#if defined(num_clusteredpointsegments) && num_clusteredpointsegments > 0
	for(int i = 0; i < num_clusteredpointsegments; i++) {
		if(clusteredpointsegments[i] == seg_cluster_id) {  //33333391.1
			float segmentClass = segmentClassifications[i];
			if(segmentClass != -1.0f) {
				uv = vec2(segmentClass / 255.0f, 0.5f);
			} else {
				uv = vec2(128.0f / 255.0f, 0.5f); // by default, assign a color different than gray, as it hides the results.
			}
		}
	}
#endif

	vec4 classColor = texture(classificationLUT, uv);
	// vec4 classColor = texture(gradient, uv);

	return classColor;
}

#if defined(custom_range)
// resolves the color used for points outside visibleRange, based on nonVisibleColorMode
vec3 resolveNonVisibleColor(vec3 fixedColor) {
	int mode = int(nonVisibleColorMode[0] + 0.5f);

	if(mode == 1) {
		return getRGB();
	}
	if(mode == 2) {
		return getClassification().rgb;
	}

	return fixedColor;
}
#endif

vec3 getReturns() {

	// 0b 00_000_111
	float rn = mod(returnNumber, 8.0f);
	// 0b 00_111_000
	float nr = mod(returnNumber / 8.0f, 8.0f);

	if(nr <= 1.0f) {
		return vec3(1.0f, 0.0f, 0.0f);
	} else {
		return vec3(0.0f, 1.0f, 0.0f);
	}

	// return vec3(nr / 4.0, 0.0, 0.0);

	// if(nr == 1.0){
	// 	return vec3(1.0, 1.0, 0.0);
	// }else{
	// 	if(rn == 1.0){
	// 		return vec3(1.0, 0.0, 0.0);
	// 	}else if(rn == nr){
	// 		return vec3(0.0, 0.0, 1.0);
	// 	}else{
	// 		return vec3(0.0, 1.0, 0.0);
	// 	}
	// }

	// if(numberOfReturns == 1.0){
	// 	return vec3(1.0, 1.0, 0.0);
	// }else{
	// 	if(returnNumber == 1.0){
	// 		return vec3(1.0, 0.0, 0.0);
	// 	}else if(returnNumber == numberOfReturns){
	// 		return vec3(0.0, 0.0, 1.0);
	// 	}else{
	// 		return vec3(0.0, 1.0, 0.0);
	// 	}
	// }
}

//both returnNumber and numberOfReturn values are required
//default renreding is: SIngle return yellow
//otherwise, one red, max blue, green something in the middle
//number of returns is static and all points have that same number
//return number is between 1 and number of returns.
vec3 getReturnNumber() {

#if defined(custom_range) && custom_range > 0

	vec3 color;
	//work on visible range
	float val = returnNumber;
	if(val > visibleRange[1]) {

		if(allVisible[1] == 0.0f) {
			isVisible = 0;
		}
		// vOpacity=0.0;//set somewhere else
		color = resolveNonVisibleColor(vec3(nonVisibleColorMax[0], nonVisibleColorMax[1], nonVisibleColorMax[2]));
		return color;
	}

	if(val < visibleRange[0]) {

		if(allVisible[0] == 0.0f) {
			isVisible = 0;
		}

		// vOpacity=0.0;//set somewhere else
		color = resolveNonVisibleColor(vec3(nonVisibleColorMin[0], nonVisibleColorMin[1], nonVisibleColorMin[2]));

		// return vec3(0.0, 0.0, 0.0);
		// color = vec3(0.0, 0.0, 0.0);
		// none=false;
		// return color;
		return color;
	}
#endif

	//otherwise keep the coloring
	if(numberOfReturns == 1.0f) {//default or no value
		return vec3(1.0f, 1.0f, 0.0f);
	} else {
		if(returnNumber == 1.0f) {
			return vec3(1.0f, 0.0f, 0.0f);
		} else if(returnNumber == numberOfReturns) {
			return vec3(0.0f, 0.0f, 1.0f);
		} else {
			return vec3(0.0f, 1.0f, 0.0f);
		}
	}
}

vec3 getNumberOfReturns() {
	float value = numberOfReturns;

	float w = value / 6.0f;

	vec3 color = texture(gradient, vec2(w, 1.0f - w)).rgb;

	return color;
}

vec3 getSourceID() {
	float w = mod(pointSourceID, 10.0f) / 10.0f;
	return texture(gradient, vec2(w, 1.0f - w)).rgb;
}

vec3 getCompositeColor() {
	vec3 c;
	float w;

	c += wRGB * getRGB();
	w += wRGB;

	c += wIntensity * getIntensity() * vec3(1.0f, 1.0f, 1.0f);
	w += wIntensity;

	c += wElevation * getElevation();
	w += wElevation;

	c += wReturnNumber * getReturnNumber();
	w += wReturnNumber;

	c += wSourceID * getSourceID();
	w += wSourceID;

	vec4 cl = wClassification * getClassification();
	c += cl.a * cl.rgb;
	w += wClassification * cl.a;

	c = c / w;

	if(w == 0.0f) {
		// c = color;
		gl_Position = vec4(100.0f, 100.0f, 100.0f, 0.0f);
	}

	return c;
}

vec3 getNormal() {
	// vec3 n_hsv = vec3( modelMatrix * vec4( normal, 0.0 )) * 0.5 + 0.5; // (n_world.xyz + vec3(1.,1.,1.)) / 2.;
	vec3 n_view = normalize(vec3(modelViewMatrix * vec4(normal, 0.0f)));
	return n_view;
}
bool applyBackfaceCulling() {
	// Black not facing vertices / Backface culling
	vec3 e = normalize(vec3(modelViewMatrix * vec4(position, 1.f)));
	vec3 n = getNormal(); // normalize( vec3(modelViewMatrix * vec4( normal, 0.0 )) );

	if((uUseOrthographicCamera && n.z <= 0.f) || (!uUseOrthographicCamera && dot(n, e) >= 0.f)) {
		return true;
	} else {
		return false;
	}
}

#if defined(color_type_matcap)
// Matcap Material
vec3 getMatcap() {
	vec3 eye = normalize(vec3(modelViewMatrix * vec4(position, 1.f)));
	if(uUseOrthographicCamera) {
		eye = vec3(0.f, 0.f, -1.f);
	}
	vec3 r_en = reflect(eye, getNormal()); // or r_en = e - 2. * dot( n, e ) * n;
	float m = 2.f * sqrt(pow(r_en.x, 2.f) + pow(r_en.y, 2.f) + pow(r_en.z + 1.f, 2.f));
	vec2 vN = r_en.xy / m + .5f;
	return texture(matcapTextureUniform, vN).rgb;
}
#endif

// Testing to feed additional parameters to the shader to have multiple rendering options
// Proposed parameters are

// positionRefValues:[xref,yref,zref]: reference values for further visualization
// isoValues:[priIso,secIso,refIso]: primary and secondary isosurface values plus start reference
// uExtraRange[x,y]: range of the extra parameter based on attribute
// uExtraScale: scaling factor for the extra parameter
// uExtraOffset: offset for the extra parameter

// in terms of functions, allowed functions include
// distance_rendering
// iso_rendering
// ramp_rendering

// requires positionRefValues, rangeValues
//   In allows to show objects based on their distance to a reference point
//   The reference point is defined by positionRefValues
//   The range of the distance is defined by rangeValues
//   The color is defined by the gradient texture

// semantics are, from a given distance, the color is defined by different clors and gradients
//  within Radius, the color is defined by the gradient texture1 and min ma
//  within 2*Radius, the color is defined by the gradient texture2

#if defined(distance_to_point) && defined(num_ranges) && num_ranges > 0

vec3 distanceRendering() {

	vec4 worldPosition = modelMatrix * vec4(position, 1.0f);

	vec3 ppos = worldPosition.xyz;
	vec3 pref = vec3(positionRef[0], positionRef[1], positionRef[2]);
	float dist = distance(ppos, pref);

	// using the first max value as the reference

	if(rangeValues[0] <= dist && dist < rangeValues[1]) {
		float w = (dist - rangeValues[0]) / (rangeValues[1] - rangeValues[0]);
		w = clamp(w, 0.0f, 1.0f);
		vec3 color = texture(gradient, vec2(w, 1.0f - w)).rgb;
		return color;
	} else {
		return vec3(0.0f, 0.0f, 0.0f);
	}
}
#endif

#if defined(draw_isolines) && draw_isolines > 0

vec3 isolinesRendering(vec3 color) {
	vec4 worldPosition = modelMatrix * vec4(position, 1.0f);
	vec3 ppos = worldPosition.xyz;
	// vec3 color=vec3(0.0, 0.0, 0.0);
	bool none = true;
	if(abs(mod(ppos.z, isoValues[1])) < isoValues[2]) {
		color = vec3(0.0f, 1.0f, 0.0f);
		// none=false;
	}
	if(abs(mod(ppos.z, isoValues[0])) < isoValues[2]) {
		color = vec3(1.0f, 0.0f, 0.0f);
		// none=false;
	}

	return color;
}
#endif

// maps a set of values to a given gradient and
// Instead of using the min max values only, adds cuttof values to the gradient, so only part of the gradient is used

// this becomes  uExtraRange[0] <= visRange[0] <= visRange[1] <= uExtraRange[1]

// a extra value does not have to be inside the values. Is a value is outside of visRange, then its not shown
//

#if defined(custom_range) && custom_range > 0

vec3 customRangeRendering() {
	// vec4 worldPosition = modelMatrix * vec4(position, 1.0);
	// vec3 ppos=worldPosition.xyz;

	vec3 color;
	bool none = true;
	// float w = (aExtra + uExtraOffset) * uExtraScale;
	float w = aExtra;
	// w = clamp(w, 0.0, 1.0);
	// vec3 color = texture(gradient, vec2(w,1.0-w)).rgb;

	// vec2 r = uExtraNormalizedRange;

	// float w = aExtra * (r.y - r.x) + r.x;

	// scale to the whole color range between 0 and 1
	// float w = (aExtra + uExtraOffset) * uExtraScale;
	//  w = clamp(w, 0.0, 1.0);

	// vec3 color = texture(gradient, vec2(w,1.0-w)).rgb;

	// vec2 r = uExtraNormalizedRange;

	// float w = aExtra * (r.y - r.x) + r.x;

	// if (visibleRange[0] < w  &&  w < visibleRange[1]){
	// w = (w - uExtraRange.x) / (uExtraRange.y - uExtraRange.x);
	// w = clamp(w, 0.0, 1.0);//redundant

	// color = texture(gradient, vec2(w, 1.0 - w)).rgb;
	// return color
	//	}else{

	if(w > visibleRange[1]) {
		w = visibleRange[1];
		if(allVisible[1] == 0.0f) {
			isVisible = 0;
		}
		// vOpacity=0.0;//set somewhere else
		color = resolveNonVisibleColor(vec3(nonVisibleColorMax[0], nonVisibleColorMax[1], nonVisibleColorMax[2]));
		return color;
	}

	if(w < visibleRange[0]) {
		w = visibleRange[0];
		if(allVisible[0] == 0.0f) {
			isVisible = 0;
		}

		// color = vec3(allVisible[0], allVisible[1], allVisible[2]);
		// vOpacity=0.0;//set somewhere else
		color = resolveNonVisibleColor(vec3(nonVisibleColorMin[0], nonVisibleColorMin[1], nonVisibleColorMin[2]));
		return color;
		// return vec3(0.0, 0.0, 0.0);
		// color = vec3(0.0, 0.0, 0.0);
		// none=false;
		// return color;
	}

	w = (w - uExtraRange.x) / (uExtraRange.y - uExtraRange.x);
	w = clamp(w, 0.0f, 1.0f); // redundant

	color = texture(gradient, vec2(w, 1.0f - w)).rgb;
	return color;
}
#endif

vec3 getExtra() {

#if defined(distance_to_point) && distance_to_point > 0
	return distanceRendering(); // considers only position
#endif

	// initial implementation for having uExtraRange and uExtraScale, uExtraOffset, skipping default implementation for extra aTTR
#if defined(custom_range) && custom_range > 0
	return customRangeRendering(); // considers oExtra value and min max data_range
#endif

	float w = (aExtra + uExtraOffset) * uExtraScale;

	// vec2 r = uExtraNormalizedRange;
	// float w = aExtra * (r.y - r.x) + r.x;

	w = (w - uExtraRange.x) / (uExtraRange.y - uExtraRange.x);

	w = clamp(w, 0.0f, 1.0f);

	// vec3 color = texture(gradient, vec2(w, 1.0 - w)).rgb;//remove once test is done
	vec3 color = vec3(0.0f, 0.0f, 1.0f); // black for testing, comment once done

	return color;
}

vec3 getColor() {
	vec3 color;
	// do not make transparent by default, only to ignore it, multypli with the uOpacity

#ifdef color_type_rgba
	color = getRGB();
#elif defined color_type_height || defined color_type_elevation
	color = getElevation();
#elif defined color_type_rgb_height
	vec3 cHeight = getElevation();
	color = (1.0f - uTransition) * getRGB() + uTransition * cHeight;
#elif defined color_type_depth
	float linearDepth = gl_Position.w;
	float expDepth = (gl_Position.z / gl_Position.w) * 0.5f + 0.5f;
	color = vec3(linearDepth, expDepth, 0.0f);
	// color = vec3(1.0, 0.5, 0.3);
#elif defined color_type_intensity
	// float w = getIntensity();
	// color = vec3(w, w, w);
	color = customIntensity();//replaces default grayscale behaviour
#elif defined color_type_gps_time
	color = getGpsTime();
#elif defined color_type_intensity_gradient
	//float w = getIntensity();
	color = customIntensity();
	//color = texture(gradient, vec2(w, 1.0f - w)).rgb;
#elif defined color_type_color
	color = uColor;
#elif defined color_type_level_of_detail
	float depth = getLOD();
	float w = depth / 10.0f;
	color = texture(gradient, vec2(w, 1.0f - w)).rgb;
#elif defined color_type_indices
	color = indices.rgb;
#elif defined color_type_classification
	vec4 cl = getClassification();
	color = cl.rgb;
#elif defined color_type_return_number
	color = getReturnNumber();
#elif defined color_type_returns
	color = getReturns();
#elif defined color_type_number_of_returns
	color = getNumberOfReturns();
#elif defined color_type_source_id
	color = getSourceID();
#elif defined color_type_point_source_id
	color = getSourceID();
#elif defined color_type_normal
	color = (modelMatrix * vec4(normal, 0.0f)).xyz;
#elif defined color_type_phong
	color = color;
#elif defined color_type_composite
	color = getCompositeColor();
#elif defined color_type_matcap
	color = getMatcap();
#elif defined color_type_segment_distance
	color = getSegmentDistanceColor();
#else
	color = getExtra();
#endif

#if defined(segment_distance_overlay) && !defined(color_type_segment_distance)
	{
		int sdBand = getSegmentDistanceBand();
		if(sdBand < uSegDistThresholdCount) {
			color = uSegDistColors[sdBand];
		}
	}
#endif

	if(backfaceCulling && applyBackfaceCulling()) {
		color = vec3(0.f);
	}

	return color;
}

float getPointSize() {
	float pointSize = 1.0f;

	float slope = tan(fov / 2.0f);
	float projFactor = -0.5f * uScreenHeight / (slope * vViewPosition.z);

	float scale = length(modelViewMatrix * vec4(0, 0, 0, 1) -
		modelViewMatrix * vec4(uOctreeSpacing, 0, 0, 1)) /
		uOctreeSpacing;
	projFactor = projFactor * scale;

	float r = uOctreeSpacing * 1.7f;
	vRadius = r;
#if defined fixed_point_size
	pointSize = size;
#elif defined attenuated_point_size
	if(uUseOrthographicCamera) {
		pointSize = size;
	} else {
		pointSize = size * spacing * projFactor;
		// pointSize = pointSize * projFactor;
	}
#elif defined adaptive_point_size
	if(uUseOrthographicCamera) {
		float worldSpaceSize = 1.0f * size * r / getPointSizeAttenuation();
		pointSize = (worldSpaceSize / uOrthoWidth) * uScreenWidth;
	} else {
		float worldSpaceSize = 1.0f * size * r / getPointSizeAttenuation();
		pointSize = worldSpaceSize * projFactor;
	}
#endif

	pointSize = max(minSize, pointSize);
	pointSize = min(maxSize, pointSize);

	vRadius = pointSize / projFactor;

	return pointSize;
}

// Step-by-step explanation
// Transform the point to polygon's clip space:

// wvp = uClipPolygonWVP[polyIdx] is the World-View-Projection matrix for the polygon.
// The point is transformed and projected to normalized device coordinates (NDC):
// pointNDC = wvp * vec4(point, 1.0);
// The x and y are divided by w to get 2D coordinates:
// pointNDC.xy = pointNDC.xy / pointNDC.w;
// Polygon vertices:

// The polygon can have up to 8 vertices (hence the loop and array size).
// uClipPolygonVCount[polyIdx] gives the number of vertices for this polygon.
// Vertices are fetched from uClipPolygonVertices.
// Ray-casting algorithm (even-odd rule):

// The function uses the classic ray-casting algorithm to determine if the point is inside the polygon.
// For each edge of the polygon, it checks if a horizontal ray from the point crosses the edge.
// If the number of crossings is odd, the point is inside; if even, it's outside.
// The variable c toggles each time the ray crosses an edge.
// Return value:

// Returns true if the point is inside the polygon, false otherwise.
// Summary
// Purpose: Checks if a point is inside a 2D polygon (after projecting from 3D).
// How: Projects the point and polygon vertices to 2D, then uses the ray-casting algorithm.
// Why: Used for clipping points in a point cloud renderer, so only points inside (or outside) user-defined polygons are rendered.

#if defined(num_clippolygons) && num_clippolygons > 0
bool pointInClipPolygon(vec3 point, int polyIdx) {

	mat4 wvp = uClipPolygonWVP[polyIdx]; // world view projection
	// vec4 screenClipPos = uClipPolygonVP[polyIdx] * modelMatrix * vec4(point, 1.0);
	// screenClipPos.xy = screenClipPos.xy / screenClipPos.w * 0.5 + 0.5;

	vec4 pointNDC = wvp * vec4(point, 1.0f); // normalized device coordinates
	pointNDC.xy = pointNDC.xy / pointNDC.w;

	int j = uClipPolygonVCount[polyIdx] - 1;
	bool c = false; // by default point is even, means outside the polygon, even means inside

	// checking each edge of the polygon from the, j = last vertex, from j=i-1  to i m i.e.
	// for (int i = 0; i < 8; i++)//this version works with at most 8 vertices
	for(int i = 0; i < max_clip_vertices; i++) // moved to use the max_clip_polygons, default set to 8
	{

		if(i == uClipPolygonVCount[polyIdx]) {
			break;
		}

		// vec3 verti = uClipPolygonVertices[polyIdx * 8 + i];//
		// vec3 vertj = uClipPolygonVertices[polyIdx * 8 + j];//8 becuase is flattened

		vec3 verti = uClipPolygonVertices[polyIdx * max_clip_vertices + i];
		vec3 vertj = uClipPolygonVertices[polyIdx * max_clip_vertices + j];

		// horitonzal line check
		// if point  crosses the edge y coords, proceed
		// line equation  xm + b
		if(((verti.y > pointNDC.y) != (vertj.y > pointNDC.y)) &&
			(pointNDC.x < (vertj.x - verti.x) * ((pointNDC.y - verti.y) / (vertj.y - verti.y)) + verti.x)) {
			c = !c; // toggles for every line crossing within the polygon
		}
		j = i;
	}

	return c;
}
#endif

// given an inverse clipBoxMatrix  of a clipBox, taking world to local, checks if a point is inside the clipBox
// by transforming a world position to local position wrt clip transformation
// point is not strictly required to be passed as parameter
// point is defined in local positino, but transformed to world position, and taken back to local position wrt cube
bool pointInClipBox(mat4 clipBoxInvMat, vec3 point) {
	// every clipBox is defined as an inverse matrix taking from world to local space
	// so checking in within -0.5 and 0.5 in all axes.
	// point in local coords, not worls

	vec4 clipPosition = clipBoxInvMat * modelMatrix * vec4(point, 1.0f);
	bool inside = -0.5f <= clipPosition.x && clipPosition.x <= 0.5f;
	inside = inside && -0.5f <= clipPosition.y && clipPosition.y <= 0.5f;
	inside = inside && -0.5f <= clipPosition.z && clipPosition.z <= 0.5f;
	return inside;
}

// Returns true when 'point' (object-space) lies inside the sphere volume defined
// by clipSphereInvMat (world→local).
// Three.js SphereGeometry(1) has radius = 1 (spans -1..+1 on each axis),
// so after applying the inverse matrix the surface is at length(localPos) == 1.0.
// (BoxGeometry(1,1,1) spans -0.5..+0.5, which is why clip boxes use 0.5 — spheres differ.)

 bool pointInClipSphere(mat4 clipSphereInvMat, vec3 point) {
 	vec4 localPos = clipSphereInvMat * modelMatrix * vec4(point, 1.0f);
 	// Surface at length == 1.0 (radius = 1 in local space)
 	return length(localPos.xyz) <= 1.0f;
 }

// Overload: also returns localDist (0 = centre, 1 = surface) for gradient colouring.
// localDist is simply length(localPos) since the radius is already 1.0.
bool pointInClipSphere(mat4 clipSphereInvMat, vec3 point, out float localDist) {
	vec4 localPos = clipSphereInvMat * modelMatrix * vec4(point, 1.0f);
	localDist = length(localPos.xyz); // 0.0 = centre, 1.0 = surface
	return localDist <= 1.0f;
}

// ---------------------------------------------------------------
// Tests whether a 3D point (world coords) lies inside a single tetrahedron
// defined by 4 vertices (a, b, c, d in world coords) using barycentric
// coordinates (scalar triple products / Cramer's rule).
// Handles arbitrary vertex winding/orientation and boundary cases.
// ---------------------------------------------------------------
bool pointInTetrahedron(vec3 p, vec3 a, vec3 b, vec3 c, vec3 d) {
	vec3 v0 = b - a;
	vec3 v1 = c - a;
	vec3 v2 = d - a;
	vec3 c12 = cross(v1, v2);
	float det = dot(v0, c12);

	if(abs(det) < 1e-7f) {
		return false; // Degenerate tetrahedron (coplanar vertices)
	}

	vec3 vp = p - a;
	float invDet = 1.0f / det;

	float u = dot(vp, c12) * invDet;
	if(u < -1e-5f || u > 1.00001f) {
		return false;
	}

	float v = dot(v0, cross(vp, v2)) * invDet;
	if(v < -1e-5f || (u + v) > 1.00001f) {
		return false;
	}

	float w = dot(v0, cross(v1, vp)) * invDet;
	if(w < -1e-5f || (u + v + w) > 1.00001f) {
		return false;
	}

	return true;
}

// Single tetrahedron overload for pointInClipTetrahedron
bool pointInClipTetrahedron(vec3 a, vec3 b, vec3 c, vec3 d, vec3 point) {
	return pointInTetrahedron(point, a, b, c, d);
}

// ---------------------------------------------------------------
// Tests whether a point in world coords lies inside any tetrahedron in an array.
// The array is expressed as [t1a, t1b, t1c, t1d, t2a, t2b, t2c, t2d, ...],
// where every four consecutive vec3 points define one tetrahedron.
// ---------------------------------------------------------------
#if defined(num_clipTetrahedralBoxes) && num_clipTetrahedralBoxes > 0
// Check if a point is inside a specific tetrahedral box (6 tetrahedra = 24 vec3 vertices)
bool pointInClipTetrahedralBox(int boxIdx, vec3 point) {
	int base = boxIdx * 24;
	for(int t = 0; t < 6; t++) {
		int idx = base + t * 4;
		vec3 a = uClipTetrahedralBoxes[idx + 0];
		vec3 b = uClipTetrahedralBoxes[idx + 1];
		vec3 c = uClipTetrahedralBoxes[idx + 2];
		vec3 d = uClipTetrahedralBoxes[idx + 3];
		if(pointInTetrahedron(point, a, b, c, d)) {
			return true;
		}
	}
	return false;
}

// Check if a point is inside any tetrahedral box in a chain (range of connected boxes)
bool pointInClipTetrahedralBoxChain(int startBox, int count, vec3 point) {
	for(int b = 0; b < count; b++) {
		if(pointInClipTetrahedralBox(startBox + b, point)) {
			return true;
		}
	}
	return false;
}

// Overload checking across all tetrahedral boxes in uClipTetrahedralBoxes
bool pointInClipTetrahedralBox(vec3 tetrahedrons[num_clipTetrahedralBoxes * 24], vec3 point) {
	int totalTets = num_clipTetrahedralBoxes * 6;
	for(int t = 0; t < totalTets; t++) {
		int idx = t * 4;
		vec3 a = tetrahedrons[idx + 0];
		vec3 b = tetrahedrons[idx + 1];
		vec3 c = tetrahedrons[idx + 2];
		vec3 d = tetrahedrons[idx + 3];
		if(pointInTetrahedron(point, a, b, c, d)) {
			return true;
		}
	}
	return false;
}
#endif



// ---------------------------------------------------------------
// Sphere world-space info extracted from its inverse matrix.
//   center : world-space centre of the sphere volume
//   axisX  : world-space X axis, length == radius along X
//   axisY  : world-space Y axis, length == radius along Y
//   axisZ  : world-space Z axis, length == radius along Z
//
// Three.js SphereGeometry(1) → local space spans [-1, +1], radius = 1.
// The clipSphereInvMat maps world → local.
// Inverting it gives world ← local, so:
//   column 3 (translation) → world centre
//   column 0 → world X axis scaled by radius (NOT half-extent — sphere radius is 1, not 0.5)
//   column 1 → world Y axis scaled by radius
//   column 2 → world Z axis scaled by radius
// ---------------------------------------------------------------
struct SphereCoords {
	vec3 center; // world-space centre of the sphere volume
	vec3 axisX;  // world-space X axis, length == radius along X
	vec3 axisY;  // world-space Y axis, length == radius along Y
	vec3 axisZ;  // world-space Z axis, length == radius along Z
};

// Returns the world-space centre and the three scaled axes of a sphere volume.
SphereCoords extractSphereCoords(mat4 clipSphereInvMat) {
	// Recover the world-space transform: world ← local
	mat4 sphereWorldMat = inverse(clipSphereInvMat);

	// Column 3 is the homogeneous translation (world-space centre)
	vec4 c = sphereWorldMat[3];
	vec3 center = c.xyz / c.w;

	// Columns 0-2 carry the scaled axis vectors.
	// Each column encodes direction × radius because the
	// local space spans [-1, +1] (SphereGeometry(1) radius = 1),
	// so a local point of (1,0,0) maps to center + axisX in world space.
	vec3 axisX = sphereWorldMat[0].xyz;
	vec3 axisY = sphereWorldMat[1].xyz;
	vec3 axisZ = sphereWorldMat[2].xyz;

	SphereCoords coords;
	coords.center = center;
	coords.axisX  = axisX;
	coords.axisY  = axisY;
	coords.axisZ  = axisZ;
	return coords;
}

// Overload — returns centre and axes via out parameters for convenience.
void extractSphereCoords(mat4 clipSphereInvMat,
                         out vec3 center,
                         out vec3 axisX,
                         out vec3 axisY,
                         out vec3 axisZ) {
	mat4 sphereWorldMat = inverse(clipSphereInvMat);
	vec4 c = sphereWorldMat[3];
	center = c.xyz / c.w;
	axisX  = sphereWorldMat[0].xyz;
	axisY  = sphereWorldMat[1].xyz;
	axisZ  = sphereWorldMat[2].xyz;
}

// Structure containing the line endpoints in world coordinates
struct BoxLineCoords {
	vec3 start;
	vec3 end;
	vec3 lineStart;
	vec3 lineEnd;
};

// Extracts the extreme points from a BoxVolume's inverse matrix that align with the line in world coordinates.
// Since the box created from LineVolumeTool aligns with the line along the local X axis (spanning -0.5 to 0.5),
// local line start is (-0.5, 0.0, 0.0) and local line end is (0.5, 0.0, 0.0).
// Inverting clipBoxInvMat recovers the box's world transformation matrix.
BoxLineCoords extractBoxLineCoords(mat4 clipBoxInvMat) {
	mat4 boxWorldMat = inverse(clipBoxInvMat);
	vec4 pStart = boxWorldMat * vec4(-0.5f, 0.0f, 0.0f, 1.0f);
	vec4 pEnd   = boxWorldMat * vec4( 0.5f, 0.0f, 0.0f, 1.0f);
	vec3 s = pStart.xyz / pStart.w;
	vec3 e = pEnd.xyz / pEnd.w;

	BoxLineCoords coords;
	coords.start = s;
	coords.end = e;
	coords.lineStart = s;
	coords.lineEnd = e;
	return coords;
}

// Overload using out parameters to return both vec3 values directly
void extractBoxLineCoords(mat4 clipBoxInvMat, out vec3 lineStart, out vec3 lineEnd) {
	mat4 boxWorldMat = inverse(clipBoxInvMat);
	vec4 pStart = boxWorldMat * vec4(-0.5f, 0.0f, 0.0f, 1.0f);
	vec4 pEnd   = boxWorldMat * vec4( 0.5f, 0.0f, 0.0f, 1.0f);
	lineStart = pStart.xyz / pStart.w;
	lineEnd   = pEnd.xyz / pEnd.w;
}


//function to test the distance to a line segment,  not exactly an ortho distance to the line segment
//takes the distance to a line segment (from a point to a line segment (from a line start to a line end))
bool lineSegmentOrtoDistance(vec3 point, vec3 lineStart, vec3 lineEnd) {
	vec3 lineDir = lineEnd - lineStart;
	vec3 pointDir = point - lineStart;
	float t = dot(pointDir, lineDir) / dot(lineDir, lineDir);
	if (t < 0.0) {
		t = 0.0;
	} else if (t > 1.0) {
		t = 1.0;
	}
	vec3 closestPoint = lineStart + t * lineDir;
	return distance(point, closestPoint) <= 1.0;

}

//this is a coarse test to speedup computations. small enough segments will make accuracy non relevant.
//simply compute a distance. Not all points will be computed as a previous inside check was performed.

float lineSegmentDistance(vec3 point, vec3 lineStart, vec3 lineEnd) {
	vec3 lineDir = lineEnd - lineStart;
	vec3 pointDir = point - lineStart;
	float lenSq = dot(lineDir, lineDir);
	if (lenSq < 1e-6) {
		return distance(point, lineStart);
	}
	float t = clamp(dot(pointDir, lineDir) / lenSq, 0.0f, 1.0f);
	vec3 closestPoint = lineStart + t * lineDir;
	return distance(point, closestPoint);
}

/** Computes the Capsule Distance (minimum distance from a 3D point to a polyline of n vertices / n - 1 segments)
 * stored as packed xyz floats in uLineDistanceTexture starting at startIndex for numFloats floats.
 * Reuses globals minLineDistance and currentLineDistance.
 */
float capsuleDistance(vec3 point, int startIndex, int numVertices) {
	float localMin = 1e20;
#if defined(num_line_distance_filters) && num_line_distance_filters > 0
	if(numVertices < 1) {
		return localMin;
	}

	vec3 segStart = vec3(
		fetchLineDistanceFloat(startIndex),
		fetchLineDistanceFloat(startIndex + 1),
		fetchLineDistanceFloat(startIndex + 2)
	);

	if(numVertices == 1) {
		currentLineDistance = distance(point, segStart);
		return currentLineDistance;
	}

	for(int i = 1; i < numVertices; i++) {
		int vIdx = startIndex + i * 3;
		vec3 segEnd = vec3(
			fetchLineDistanceFloat(vIdx),
			fetchLineDistanceFloat(vIdx + 1),
			fetchLineDistanceFloat(vIdx + 2)
		);
		currentLineDistance = lineSegmentDistance(point, segStart, segEnd);
		localMin = min(localMin, currentLineDistance);
		segStart = segEnd;
	}
#endif
	return localMin;
}

float capsuleDistance(int startIndex, int numVertices) {
	vec3 worldPos = (modelMatrix * vec4(position, 1.0f)).xyz;
	return capsuleDistance(worldPos, startIndex, numVertices);
}



// bool doColorize(int operator, int attributeIdx, float attributeValue, float compareValue, int startIndex, int endIndex) {
	//have to check if i am inside
	// olderColor = assignedColor;

// }



/** Takes an attribute, which for the time being is classification, but mostly a packed attribute index
 * and compares it against another value, either attribute or contant value
 *
 * HAve two options, one is to directly extract a filter from all arrays. other is to explicitely receive the values
 */

bool doLogicalEval(int operator, int attributeIdx, float attributeValue, float compareValue, int startIndex, int endIndex) {

	bool result = false;
#if defined(num_float_values) && num_float_values > 0

	switch(operator) {


		//removed non logical operators and moved outside


		case OP_EQUALS_CONST:
			result = attributeValue == uFloatFilterValues[startIndex];
			break;
		case OP_EQUALS_ATTRIBUTE:
			result = attributeValue == attributeValue;
			break;
		case OP_LESS_THAN_CONST:
			result = attributeValue < uFloatFilterValues[startIndex];
			break;
		case OP_LESS_THAN_ATTRIBUTE:
			result = attributeValue < attributeValue;
			break;
		case OP_LESS_THAN_EQ_CONST:
			result = attributeValue <= uFloatFilterValues[startIndex];
			break;
		case OP_LESS_THAN_EQ_ATTRIBUTE:
			result = attributeValue <= attributeValue;
			break;
		case OP_GREATER_THAN_CONST:
			result = attributeValue > uFloatFilterValues[startIndex];
			break;
		case OP_GREATER_THAN_ATTRIBUTE:
			result = attributeValue > attributeValue;
			break;
		case OP_GREATER_THAN_EQ_CONST:
			result = attributeValue >= uFloatFilterValues[startIndex];
			break;
		case OP_GREATER_THAN_EQ_ATTRIBUTE:
			result = attributeValue >= attributeValue;
			break;
		case OP_DISTINCT_CONST:
			result = attributeValue != uFloatFilterValues[startIndex];
			break;
		case OP_DISTINCT_ATTRIBUTE:
			result = attributeValue != compareValue; // todo fix it
			break;
		case OP_RANGE_INCINC:
			// requires indices, keep to float
			result = (uFloatFilterValues[startIndex] <= attributeValue) && attributeValue <= uFloatFilterValues[endIndex];
			break;
		case OP_RANGE_INCEXC:
			result = (uFloatFilterValues[startIndex] <= attributeValue) && attributeValue < uFloatFilterValues[endIndex];
			break;
		case OP_RANGE_EXCINC:
			result = (uFloatFilterValues[startIndex] < attributeValue) && attributeValue <= uFloatFilterValues[endIndex];
			break;
		case OP_RANGE_EXCEXC:
			result = (uFloatFilterValues[startIndex] < attributeValue) && attributeValue < uFloatFilterValues[endIndex];
			break;
		case OP_IN: {
			result = false;
			for(int i = startIndex; i <= endIndex; i++) {
				if(attributeValue == uFloatFilterValues[i]) {
					result = true;
					break;
				}
			}
			break;
		}
		case OP_OUT: { // not
			result = true;
			for(int i = startIndex; i <= endIndex; i++) {
				if(attributeValue == uFloatFilterValues[i]) {
					result = false;
					break;
				}
			}
			break;
		}
		case OP_OUTSIDE_RANGE_INCINC: // not working
			result = attributeValue <= uFloatFilterValues[startIndex] || attributeValue >= uFloatFilterValues[endIndex];
			break;
		case OP_OUTSIDE_RANGE_INCEXC: // not working
			result = attributeValue <= uFloatFilterValues[startIndex] || attributeValue > uFloatFilterValues[endIndex];
			break;
		case OP_OUTSIDE_RANGE_EXCINC: // not working
			result = attributeValue < uFloatFilterValues[startIndex] || attributeValue >= uFloatFilterValues[endIndex];
			break;
		case OP_OUTSIDE_RANGE_EXCEXC: // not working
			result = attributeValue <= uFloatFilterValues[startIndex] || attributeValue >= uFloatFilterValues[endIndex];
			break;
		default: // for debug
			result = true; // was inside, keep inside for debug
			assignedColor = vec3(1.0, 1.0, 0.0);
			colorize = true;
			highlight = false;
			break;
	}

#endif

	///////////////////////////////////////////////////

	return result;
}

// requires
// #if defined(num_clippolygons) && num_clippolygons > 0
void doClipping(bool inside) {

	{
		vec4 cl = getClassification();
		if(cl.a == 0.0f) {
			gl_Position = vec4(100.0f, 100.0f, 100.0f, 0.0f);

			return;
		}
	}

#if defined(clip_return_number_enabled)
	{ // return number filter
		vec2 range = uFilterReturnNumberRange;
		if(returnNumber < range.x || returnNumber > range.y) {
			gl_Position = vec4(100.0f, 100.0f, 100.0f, 0.0f);

			return;
		}
	}
#endif

#if defined(clip_number_of_returns_enabled)
	{ // number of return filter
		vec2 range = uFilterNumberOfReturnsRange;
		if(numberOfReturns < range.x || numberOfReturns > range.y) {
			gl_Position = vec4(100.0f, 100.0f, 100.0f, 0.0f);

			return;
		}
	}
#endif

#if defined(clip_gps_enabled)
	{ // GPS time filter
		float time = (gpsTime + uGpsOffset) * uGpsScale;
		vec2 range = uFilterGPSTimeClipRange;

		if(time < range.x || time > range.y) {
			gl_Position = vec4(100.0f, 100.0f, 100.0f, 0.0f);

			return;
		}
	}
#endif

#if defined(clip_point_source_id_enabled)
	{ // point source id filter
		vec2 range = uFilterPointSourceIDClipRange;
		if(pointSourceID < range.x || pointSourceID > range.y) {
			gl_Position = vec4(100.0f, 100.0f, 100.0f, 0.0f);

			return;
		}
	}
#endif

	//profile clipping variables
	int clipVolumesCount = 0;
	int insideCount = 0;

	int clipProfileBoxesCount = 0;
	int insideProfileCount = 0;

	//profile clipboxes
	#if defined(num_clipprofileboxes) && num_clipprofileboxes > 0
	for(int i = 0; i < num_clipprofileboxes; i++) {
		vec4 clipPosition = clipProfileBoxes[i] * modelMatrix * vec4(position, 1.0f);
		bool inside = -0.5f <= clipPosition.x && clipPosition.x <= 0.5f;
		inside = inside && -0.5f <= clipPosition.y && clipPosition.y <= 0.5f;
		inside = inside && -0.5f <= clipPosition.z && clipPosition.z <= 0.5f;

		insideProfileCount = insideProfileCount + (inside ? 1 : 0);
		clipProfileBoxesCount++;
	}
	#endif
	if(insideProfileCount > 0) {

		//some color
		vColor.r = 0.627f; vColor.g = 0.988f; vColor.b = 0.992f; // previous only more red
		return;//if return, means profile goes on top
	}

	// #if defined(num_clipboxes) && num_clipboxes > 0
	// 	for(int i = 0; i < num_clipboxes; i++){
	// 		vec4 clipPosition = clipBoxes[i] * modelMatrix * vec4( position, 1.0 );
	// 		bool inside = -0.5 <= clipPosition.x && clipPosition.x <= 0.5;
	// 		inside = inside && -0.5 <= clipPosition.y && clipPosition.y <= 0.5;
	// 		inside = inside && -0.5 <= clipPosition.z && clipPosition.z <= 0.5;

	// 		insideCount = insideCount + (inside ? 1 : 0);
	// 		clipVolumesCount++;
	// 	}
	// #endif
	// if(insideCount > 0){

	// 	//some color
	// 		vColor.r += 0.5; // or colorize later
	// 		return;
	// }

	//bool active_ = false;//now global
	//bool visible = true;//now global

	//Active comes from the clustering tool, so all segment ids should be tested

	// #if defined(num_clusteredpointsegments) && num_clusteredpointsegments > 0
	// 	for(int i = 0; i < num_clusteredpointsegments; i++) {
	// 		if(clusteredpointsegments[i] == seg_cluster_id) {
	// 			active_ = activeStates[i];
	// 			highlight = selectedStates[i];//not in use here
	// 			visible = visibleStates[i];//not in use here
	// 			highlightColor = vec3(0, 0, 1);
	// 			inside=true;
	// 			i = num_clusteredpointsegments;//finish loop

	// 		}
	// 	}
	// #endif

	//all points have to set a clip task

	if(clipTask == CLIPTASK_NONE) {

		colorize = false;
		highlight = false; // no highlight
		active_ = false;
	}

	if(clipTask == CLIPTASK_ACTIVE) {
		//show points within the cluster

		highlight = false;//doesnt matter
		active_ = true;

	} else if(clipTask == CLIPTASK_SHOW_INSIDE) {
		visible = inside;

	} else if(clipTask == CLIPTASK_SHOW_OUTSIDE) {
		// show points outside the clip box

		visible = !inside;
		highlight = false;
		colorize = false;

	} else if(clipTask == CLIPTASK_GRAYSCALE) {
		grayscaleAnything = true;
		grayscaleThis = true;
		visible = true;

	} else if(clipTask == CLIPTASK_HIGHLIGHT) {
		// highlight = true;

	}

	// Light grayscale (75% intensity)
	float grayLight = 0.75f * (0.299f * vColor.r + 0.587f * vColor.g + 0.114f * vColor.b);

	// Medium grayscale (50% intensity)
	float grayMedium = 0.5f * (0.299f * vColor.r + 0.587f * vColor.g + 0.114f * vColor.b);

	// Dark grayscale (25% intensity)
	float grayDark = 0.25f * (0.299f * vColor.r + 0.587f * vColor.g + 0.114f * vColor.b);

	// Your 75% version (from line 1381)
	float grayScale75p = 3.0f * (0.299f * vColor.r + 0.587f * vColor.g + 0.114f * vColor.b) / 4.0f;

	if(inside) {

		if(active_) //current cluster under mouse, highlight by default in custom green plus greyscale
		{
			//make it greyscale and add some color

			vColor.r = grayLight + activeColor.r / 2.0f;
			vColor.g = grayLight + activeColor.g / 2.0f;
			vColor.b = grayLight + activeColor.b / 2.0f;

			// vColor.r = activeColor.r ;
			// vColor.g = activeColor.g ;
			// vColor.b = activeColor.b ;

			// vColor.r = 0.0f;
			// vColor.g = 1.0f;
			// vColor.b = 1.0f;
			return;
		}
		if(colorize) {

			vColor.r = assignedColor.r;
			vColor.g = assignedColor.g;
			vColor.b = assignedColor.b;

			// vColor.r = 0.0f;
			// vColor.g = 1.0f;
			// vColor.b = 0.0f;
			return;
		}
		if(highlight) //STD potree code.  if highlight take the available box color and apply some greyscale .Default action for volumes and polygons is to highlight
		{
			//vec3 hColor = vec3(0.5f, 0.0f, 0.0f); // red
			//			vec3 hColor = vec3(1.0f, 1.07f, 0.0f); // yellow

			//vec3 highlightColor = vec3(1.0f, 0.0f, 0.0f); //

			// vColor.r = grayScale75p + highlightColor.r / 2.0f;
			// vColor.g = grayScale75p + highlightColor.g / 2.0f;
			// vColor.b = grayScale75p + highlightColor.b / 2.0f;

			// vColor.r = 0.0f;
			// vColor.g = 1.0f;
			// vColor.b = 0.0f;
			return;
		}

		// 		if(colorize && !active_) //STD potree code.  if highlight take the available box color and apply some greyscale .Default action for volumes and polygons is to highlight
		// 		{
		// 			//vec3 hColor = vec3(0.5f, 0.0f, 0.0f); // red
		// //			vec3 hColor = vec3(1.0f, 1.07f, 0.0f); // yellow

		// 			vColor.r = highlightColor.r;
		// 			vColor.g = highlightColor.g;
		// 			vColor.b = highlightColor.b;

		// 			// vColor.r = 0.0f;
		// 			// vColor.g = 1.0f;
		// 			// vColor.b = 0.0f;
		// 			return;
		// 		}

		if(clipTask == CLIPTASK_SHOW_OUTSIDE) {//render points outside normally or simply do nothing
			//do not change its colour
			// colorize=false;
			// high
			gl_Position = vec4(100.0f, 100.0f, 100.0f, 0.0f);

			return;

		}

		if(grayscaleAnything && grayscaleThis)//just ignores other coloring and turn into greyscale all but
		// also points not inside filtered  are marked with greyscale under this asumption as they are not overriden by next filtering.
		{
			//can be done as lighter greyscale plus some color
			float grayScale = 0.299f * vColor.r + 0.587f * vColor.g + 0.114f * vColor.b;
			vColor.r = grayScale + highlightColor.r / 2.0f;
			vColor.g = grayScale + highlightColor.g / 2.0f;
			vColor.b = grayScale + highlightColor.b / 2.0f;

			//for testing magenta for greyscale
			// vColor.r = 0.0f;
			// vColor.g = 0.0f;
			// vColor.b = 1.0f;
			return;
		}

	}
	///////////////////////////////////////////////////////////////////////
	//OUTSIDE //outside, NO HIGHLIGHT, NO COLORIZE
	///////////////////////////////////////////////////////////////////////
	else {

		// if(colorize && stopped) {

		// 	// vColor.r = assignedColor.r;
		// 	// vColor.g = assignedColor.g;
		// 	// vColor.b = assignedColor.b;
		// 	return;
		// }

		if(active_) {

			// float grayScale75p = 3.0f * (0.299f * vColor.r + 0.587f * vColor.g + 0.114f * vColor.b) / 4.0f;
			// vColor.r = grayScale75p + 0.71f / 2.0f;
			// vColor.g = grayScale75p + 1.0f / 2.0f;
			// vColor.b = grayScale75p + 0.631f / 2.0f;

			// vColor.r = grayScale75p + 0.0f;//casting?
			// vColor.g = grayScale75p + 0.0f;
			// vColor.b = grayScale75p + 0.0f;

			// vec3 activeColor = vec3(0.0f, 1.0f, 1.0f); // green

			vColor.r = grayDark + activeColor.r / 2.0f;
			vColor.g = grayDark + activeColor.g / 2.0f;
			vColor.b = grayDark + activeColor.b / 2.0f;

			// vColor.r = grayScale75p ;
			// vColor.g = grayScale75p ;
			// vColor.b = grayScale75p ;

			// vColor.r = 0.0f;
			// vColor.g = 1.0f;
			// vColor.b = 1.0f;
			return;
		}

		if(clipTask == CLIPTASK_SHOW_OUTSIDE) {//render points outside normally or simply do nothing
			//do not change its colour, just show them
			return;

		}

		if(clipTask == CLIPTASK_SHOW_INSIDE) {//render points outside normally or simply do nothing
			//do not change its colour
			gl_Position = vec4(100.0f, 100.0f, 100.0f, 0.0f);

			return;

		}

		if(grayscaleAnything && grayscaleThis) {
			// float grayScale75p = 3.0f * (0.299f * vColor.r + 0.587f * vColor.g + 0.114f * vColor.b) / 4.0f;
			// // vColor.r = grayScale75p + 0.71f / 2.0f;
			// // vColor.g = grayScale75p + 1.0f / 2.0f;
			// // vColor.b = grayScale75p + 0.631f / 2.0f;

			// vColor.r = grayScale75p + 0.0f;//casting?
			// vColor.g = grayScale75p + 0.0f;
			// vColor.b = grayScale75p + 0.0f;
			return;
		}
		//no highlight outside selection
		//cliptask_show_inside does not apply here

		//

	}

}



bool checkInsideCluster() {
	bool isInside = true;
#if defined(num_clusteredpointsegments) && num_clusteredpointsegments > 0

	for(int i = 0; i < num_clusteredpointsegments; i++) {
		if(clusteredpointsegments[i] == seg_cluster_id) {

			visible = visibleStates[i];//not in use here

			active_ = activeStates[i];
			//highlight = selectedStates[i];//not in use here
			//highlightColor = vec3(0, 0, 1);
			isInside = true;//used for preview but

			if(colorize) {
				highlight = false;
				//colorize=true;
			} else {
				highlight = true;
			}

			//colorize and visible, applu
			//inside and not visible, i.e. disabled, still make it visible

			//not inside and visible, nothing
			//not inside and not visible then make it not inside still not visible
			//i = num_clusteredpointsegments;//finish loop
			return isInside;

			// visible=visible_;

		}

	}
	isInside = false;
	//colorize=false;
#endif
	return isInside;
}

////////////////////////////////////////////////////////////////////////////////////////////
// Filtering is set appart from  clipping by passing through a set of spatial an logical filters
// the general worlkflow is a cascade  of  spatial  and logical filters, so resulting poing gets a true or false value
// post actions after filtering are can be highlight, color replacement as value replacement or show/hide

//   [ FILTERtype1, FILTERType2, ..., STOP, FILTERTypeN, STOP, FILTERTypeN+1, ...]

// works differently from clipping, as it does not take in or out directly points, just signals them with true or false



// #define num_clipboxes 22//added outside, while defining the uniform list
//  check all the required variables are defined

// #define num_mixed_filters 22//come from outside
// uniform int uMixedFilters[num_mixed_filters]; // mixed filters list, each entry is an action in sequence

// PLACES TO LOOK AT
// scene ???  After adding a Volume or  polygonClipVolume, an event is dispatched
// polygon_volume_clip_added and volume_added
// and the corresponding items are added to the arrays

// places to look at

// 1) ui feeds scene data
// 2) actual data is stored in scene.js
// 3) viewer.js   @ update()  sET THE CORRESPONDING POINTCLOUD MATERIAL UNIFORMS automatically from material
// 4) pointcloudmaterial.js  @ update()  SET THE CORRESPONDING POINTCLOUD MATERIAL UNIFORMS and defines

// 5) POTREERENDERER.JS    add or update DEFINES FOR CONSTANTS IN renderOctree()
//					SET UNIFORMS FOR REQUIRED ARRAYS LIKE CLIPBOXES, POLYGONcLIPBOXES, CLIPBOXES,
//  MIXEDFILTERS IS SPECIFICALLY ADDED TO HAVE THIS METHOD WORKING

// This place is easier to work as here directly things are added

bool doFiltering(bool isInside) {

	if(!isInside) {
		return isInside;//skip some processing
	}

	bool globalValue = false;		// global value for all applied filters . all stacked filters are evaluated by OR
	bool currentFilterChainValue = true; // Each filter list until STOP is evaluated by AND by default but some steps can be OR or XOR evaluated
	stopped = true;
	colorize = false;
	// vec3 current_xyz = position;	// if some other positional filters applied
	vec4 worldPosition = modelMatrix * vec4(position, 1.0f);
	vec4 mvPosition = modelViewMatrix * vec4(position, 1.0f); // needed for sphere filter

	//vec3 ppos = worldPosition.xyz;

	// code for complex spatial and logical filtering. depends on a filter list
	//[ filterType1, filterType2, ..., stop,filterTypeN, stop, filterTypeN+1, ...]
	//  where stop is a value that indicates the end of the filter and compute output values
	// at the end all data is cascaded

	// int filterIndex = 0;

	int polygonFilterIndex = 0;
	int boxFilterIndex = 0;
	int sphereFilterIndex = 0;
	int tetboxFilterIndex = 0;
	int tetVolumeFilterIndex = 0;

	int logicFilterIndex = 0;




	//////////////////////////////////////////
	//large mixed filters section
	{
	#if defined(mixed_filters) && mixed_filters > 0

			// dont check other variables as they were required to reach this state, but are still commited

			// float current_value = aExtra; // move this attribute


			// #if defined(num_clipboxes) && num_clipboxes > 0
			// {
			// 	// pre-pass: global min distance to every line box containing the point
			// 	int preBoxIdx = 0;
			// 	minLineDistance = 1e20;
			// 	for(int j = 0; j < mixed_filters; j++) {
			// 		int ft = uMixedFilters[j];
			// 		if(ft == FILTER_BOXVOLUME) {
			// 			preBoxIdx++;
			// 		} else if(ft == FILTER_LINEBOXVOLUME) {
			// 			if(pointInClipBox(clipBoxes[preBoxIdx], position)) {
			// 				BoxLineCoords c = extractBoxLineCoords(clipBoxes[preBoxIdx]);
			// 				minLineDistance = min(minLineDistance, lineSegmentDistance(worldPosition.xyz, c.lineStart, c.lineEnd));
			// 			}
			// 			preBoxIdx++;
			// 		}
			// 	}
			// }
			// #endif

			// Reset global minLineDistance before iterating mixed filters; each OP_CAPSULE_DISTANCE
			// filter computes its own linestring distance and only wins if closer than previous matches.
			minLineDistance = 1e20;


			for(int i = 0; i < mixed_filters; i++) {
				bool isIn = true;

				// each entry in the filter list points to a filter type or an stop value
				int filterType = uMixedFilters[i];

				switch(filterType) {
					///////////////////////////////////////////////////////////////
					// point in clip sphere
					#if defined(num_clipspheres) && num_clipspheres > 0
					case FILTER_SPHEREVOLUME: {
						// check if point is inside sphere volume
						float localDist = 0.0f;
						isIn = pointInClipSphere(uClipSpheres[sphereFilterIndex], position, localDist);
						currentFilterChainValue = currentFilterChainValue && isIn;
						stopped = false;

						if(isIn) {
							assignedColor = vec3(1.0, 0.0, 0.0);
							// Use localDist for gradient colouring (0=centre, 1=surface):
							// assignedColor = mix(vec3(1,0,0), vec3(0,0,1), localDist);
							// assignedColor = vec3(boxColors[boxFilterIndex].x, boxColors[boxFilterIndex].y, boxColors[boxFilterIndex].z);
						}
						sphereFilterIndex++;
						break;
					}
					#endif

					///////////////////////////////////////////////////////////////
					// point in tetrahedral box volume
					#if defined(num_clipTetrahedralBoxes) && num_clipTetrahedralBoxes > 0
					case FILTER_TETRAHEDRALBOXVOLUME: {
						int count = 1;
						#if defined(max_clip_tet_volumes) && max_clip_tet_volumes > 0
						if(tetVolumeFilterIndex < max_clip_tet_volumes && uClipTetVolumeBoxCounts[tetVolumeFilterIndex] > 0) {
							count = uClipTetVolumeBoxCounts[tetVolumeFilterIndex];
						} else {
							count = num_clipTetrahedralBoxes - tetboxFilterIndex;
						}
						#else
						count = num_clipTetrahedralBoxes - tetboxFilterIndex;
						#endif
						if(count < 1) count = 1;

						// check if point is inside any tetrahedron in this volume's chain
						isIn = pointInClipTetrahedralBoxChain(tetboxFilterIndex, count, worldPosition.xyz);
						currentFilterChainValue = currentFilterChainValue && isIn;
						stopped = false;

						if(isIn) {
							assignedColor = vec3(1.0, 0.0, 0.0);
						}
						tetboxFilterIndex += count;
						tetVolumeFilterIndex++;
						break;
					}
					#endif

					///////////////////////////////////////////////////////////////
					// point in clip box & boxlinevolume
					#if defined(num_clipboxes) && num_clipboxes > 0
					case FILTER_BOXVOLUME: {
						// check if point is inside box
						isIn = pointInClipBox(clipBoxes[boxFilterIndex], position);
						currentFilterChainValue = currentFilterChainValue && isIn;
						stopped = false;

						if(isIn) {
							assignedColor = vec3(boxColors[boxFilterIndex].x, boxColors[boxFilterIndex].y, boxColors[boxFilterIndex].z);
						}
						boxFilterIndex++;
						break;
					}
					case FILTER_LINEBOXVOLUME: {
						// a point in clip is the same but a distance function is computed and used to render on a scale
						isIn = pointInClipBox(clipBoxes[boxFilterIndex], position);//same check
						currentFilterChainValue = currentFilterChainValue && isIn;
						stopped = false;

						if(isIn) {
							assignedColor = vec3(1.0, 1.0, 1.0);//box color
						}
						boxFilterIndex++;
						break;
					}
					#endif

					////////////////////////////////////////////////////////////////
					// clip polygon volume
					#if defined(num_clippolygons) && num_clippolygons > 0
					case FILTER_POLYGON: {
						isIn = pointInClipPolygon(position, polygonFilterIndex);
						currentFilterChainValue = currentFilterChainValue && isIn;
						stopped = false;

						//colorize version
						if(isIn) {//change color based on object color
							highlight = false;
							assignedColor = vec3(uClipPolygonColor[polygonFilterIndex].x, uClipPolygonColor[polygonFilterIndex].y, uClipPolygonColor[polygonFilterIndex].z);
						}

						polygonFilterIndex++;
						break;
					}
					#endif

					////////////////////////////////////////////////////////////////////
					// logical filters
					#if defined(num_logical_filters) && num_logical_filters > 0
					case FILTER_LOGIC: {
						int currentOperator = uFilterList[logicFilterIndex];
						int attribIdx = uFilterList[logicFilterIndex + 1];
						int index1 = uFilterList[logicFilterIndex + 2];
						int index2 = uFilterList[logicFilterIndex + 3];
						int listType = uFilterList[logicFilterIndex + 4];
						logicFilterIndex += 5;

						float currAttVal = 0.0f;
						switch(attribIdx) {
							case -3:
								currAttVal = worldPosition.z;
								break;
							case -2:
								currAttVal = worldPosition.y;
								break;
							case -1:
								currAttVal = worldPosition.x;
								break;
							default:
								currAttVal = filterPackedAttributes[attribIdx];// testing with position.z
								break;
						}

						//////////// STOP / logical operator dispatch
						switch(currentOperator) {
							case OP_STOP: {
								// stop value, means end of the filter list and final color set
								if(i == 0) {
									// if is the first filter, just return the false value
									currentFilterChainValue = false; // return true or false, depending on the filters applied
								}

								if(currentFilterChainValue && !stopped) {//if point passed current chain
									olderColor = assignedColor;
									lastClassification = currentClassification;
									globalValue = globalValue || true;
								} else {
									assignedColor = olderColor;//current block failed and must return to older color if any, but better
									currentClassification = lastClassification;
								}

								currentFilterChainValue = true; // reset for next filter
								stopped = true;
								break;
							}

							#if defined(num_float_values) && num_float_values > 0
							case OP_COLORIZE: {
								int startIndex = int(uFloatFilterValues[index1]);
								int attributeIdx=index1;
								//the other indices are not used,

								assignedColor = vec3(uFloatFilterValues[startIndex], uFloatFilterValues[startIndex + 1], uFloatFilterValues[startIndex + 2]);
								colorize = true;
								highlight = false;//may not be required

								//have to store the last

								#if defined(visible_classes) && visible_classes > 0
								//  //takes as classification value
								lastClassification = currentClassification;
								currentClassification = attribIdx;
								// currentClassification = index1;
								// isVisible = uVisibleClasses[attributeIdx];// == 0 ? 0 :1;
								// // isVisibleClassification=true;
								#endif

								isIn = true;
								currentFilterChainValue = currentFilterChainValue && isIn;
								stopped = false;
								break;
							}
							#endif

							case OP_CAPSULE_DISTANCE: {
								// [operator, numVertices, dataOffset, numColors, listType]
								#if defined(num_line_distance_filters) && num_line_distance_filters > 0
								int numVertices = attribIdx;
								int dataOffset = index1;
								int numColors = index2;

								int vertexStart = dataOffset + numColors * 5; // 2*numColors ranges + 3*numColors rgb
								float filterDist = capsuleDistance(worldPosition.xyz, vertexStart, numVertices);

								// Only colorize from this filter if its linestring is closer than any previous match
								if(filterDist < minLineDistance) {
									for(int c = 0; c < numColors; c++) {
										float minDistance = fetchLineDistanceFloat(dataOffset + c * 2);
										float maxDistance = fetchLineDistanceFloat(dataOffset + c * 2 + 1);

										if(filterDist < maxDistance && filterDist >= minDistance) {
											int colorOffset = dataOffset + numColors * 2 + c * 3;
											assignedColor = vec3(
												fetchLineDistanceFloat(colorOffset),
												fetchLineDistanceFloat(colorOffset + 1),
												fetchLineDistanceFloat(colorOffset + 2)
											);
											minLineDistance = filterDist;
											if(currentFilterChainValue) {
												olderColor = assignedColor;
												globalValue = true;
											}
											colorize = true;
											highlight = false;
											break;
										}
									}
								}
								#endif
								break;
							}
							//not in use really as requires chainedboxes and is odd
							// case OP_DISTANCE_MAP: {
							// 	//performs a discrete coloring starting from the min distance to the max distance at equal spaces, using the number of colors provided
							// 	//have to check if i am inside
							// 	// olderColor = assignedColor;
							// 	//have to scale the colors between the min and max distance, i.e. first color
							// 	float minDistance = uFloatFilterValues[startIndex];
							// 	float maxDistance = uFloatFilterValues[startIndex + 1];
							// 	if(minDistance <= minLineDistance && minLineDistance <= maxDistance) {
							// 		float numSlots = float(attributeIdx); // attributeIdx is the number of slots in color range
							// 		float slotWidth = (maxDistance - minDistance) / numSlots;
							// 		int slotIdx = clamp(int((minLineDistance - minDistance) / slotWidth), 0, int(numSlots) - 1);

							// 		// get the color for this slot from the predefined array
							// 		assignedColor = vec3(
							// 			uFloatFilterValues[startIndex + 2 + slotIdx * 3],
							// 			uFloatFilterValues[startIndex + 2 + slotIdx * 3 + 1],
							// 			uFloatFilterValues[startIndex + 2 + slotIdx * 3 + 2]
							// 		);
							// 		result = true;
							// 		colorize = true;
							// 		highlight = false;
							// 	} else {
							// 		result = false;
							// 		colorize = true;
							// 		highlight = false;
							// 	}
							// 	//as this is not assigned to classification, skip it so it stays at -1
							// 	//clipTask= CLIPTASK_COLORIZE;
							// 	break;
							// }


							default: {
								/////////////logical
								#if defined(num_float_values) && num_float_values > 0
								isIn = doLogicalEval(currentOperator, attribIdx, currAttVal, uFloatFilterValues[index1], index1, index2); // do not increase the float index

								currentFilterChainValue = currentFilterChainValue && isIn;
								stopped = false;
								#endif

								if(isIn) {//change color based on object color
									highlight = false;
								}
								break;
							}
						}
						break;
					}
					#endif

					///////// adding the new type RENDERING
					case FILTER_RENDER:
					default:
						break;
				}




			} //finish for loop

	#endif  //end sectio for mixed filters
	}

	////////////////////////////////////////////////////////
	if(!stopped) {
		if(currentFilterChainValue) {
			globalValue = globalValue || true;
			olderColor = assignedColor;
			lastClassification = currentClassification;
		} else {
			assignedColor = olderColor;
			currentClassification = lastClassification;
		}
	}

	if(globalValue) {
		colorize = true;
	} else {
		colorize = false;
	}

	return globalValue; // return the global value, true or false, depending on the filters applied
}


//i can make a doRendering(); so only those within a class are rendered


//
// ##     ##    ###    #### ##    ##
// ###   ###   ## ##    ##  ###   ##
// #### ####  ##   ##   ##  ####  ##
// ## ### ## ##     ##  ##  ## ## ##
// ##     ## #########  ##  ##  ####
// ##     ## ##     ##  ##  ##   ###
// ##     ## ##     ## #### ##    ##
//

void main() {
	vec4 mvPosition = modelViewMatrix * vec4(position, 1.0f);
	vViewPosition = mvPosition.xyz;
	gl_Position = projectionMatrix * mvPosition;
	vLogDepth = log2(-mvPosition.z);

	// gl_Position = vec4(0.0, 0.0, 0.0, 1.0);
	// gl_PointSize = 5.0;

	// POINT SIZE
	float pointSize = getPointSize();
	// float pointSize = 2.0;
	gl_PointSize = pointSize;
	vPointSize = pointSize;

	isVisible = 1;

	// #if defined(custom_range)
	// if(allVisible[0] == 0.0)	{
	// 	isVisible=0;
	// } //color for the min value
	// #endif

	// COLOR
	// vOpacity = 1.0;

	vColor = getColor();

#if defined(color_type_segment_distance) || defined(segment_distance_overlay)
	// Coarse levels draw big points; capping the coloured ones keeps the
	// coloured area close to the data instead of a splat's footprint.
	if(uSegDistMaxPointSize > 0.0f && segmentDistanceBand >= 0 && segmentDistanceBand < uSegDistThresholdCount) {
		gl_PointSize = min(gl_PointSize, uSegDistMaxPointSize);
		vPointSize = gl_PointSize;
	}
#endif

	// gl_Position = vec4(0.0, 0.0, 0.0, 1.0);
	// gl_Position = vec4(position.xzy / 1000.0, 1.0 );

	// gl_PointSize = 5.0;
	// vColor = vec3(1.0, 1.0, 1.0);

	// only for "replacing" approaches
	// if(getLOD() != uLevel){
	// 	gl_Position = vec4(10.0, 10.0, 10.0, 1.0);
	// }

	#if defined hq_depth_pass
		float originalDepth = gl_Position.w;
		float adjustedDepth = originalDepth + 2.0f * vRadius;
		float adjust = adjustedDepth / originalDepth;

		mvPosition.xyz = mvPosition.xyz * adjust;
		gl_Position = projectionMatrix * mvPosition;
	#endif

	bool isInside = true;

	#if defined(num_clusteredpointsegments) && num_clusteredpointsegments > 0
	// isInside =
	checkInsideCluster();//not accounted for the inside, t hat comes from filtering, t his only sets active
	#endif

	//doFiltering
	#if defined(mixed_filters) && mixed_filters > 0
	isInside = doFiltering(isInside); // position is in world space, so pass it as parameter

		#if defined(visible_classes) && visible_classes > 0
			if(isInside && currentClassification > -1) {
				isVisible = uVisibleClasses[currentClassification];// == 0 ? 0 :1;
			}

	//adding a custom case for not rendering based on class colors but using Logical Filters
			if(isInside 		) {
				isVisible = 1;// == 0 ?		 0 :1;
			}


		#endif

		// #if defined(num_line_distance_filters) && num_line_distance_filters > 0

		// 		doRendering(isInside);
		// #endif

	#endif

	// CLIPPING
	doClipping(isInside);//requires inside, also deals with profile clip boxes, which should be changed

#if defined(num_clipspheres) && num_clipspheres > 0
	for(int i = 0; i < num_clipspheres; i++) {
		vec4 sphereLocal = uClipSpheres[i] * mvPosition;

		float distance = length(sphereLocal.xyz);

		if(distance < 1.0f) {
			float w = distance;
			vec3 cGradient = texture(gradient, vec2(w, 1.0f - w)).rgb;

			vColor = cGradient;
			// vColor = cGradient * 0.7 + vColor * 0.3;
		}
	}
#endif

#if defined(num_shadowmaps) && num_shadowmaps > 0

	const float sm_near = 0.1f;
	const float sm_far = 10000.0f;

	for(int i = 0; i < num_shadowmaps; i++) {
		vec3 viewPos = (uShadowWorldView[i] * vec4(position, 1.0f)).xyz;
		float distanceToLight = abs(viewPos.z);

		vec4 projPos = uShadowProj[i] * uShadowWorldView[i] * vec4(position, 1);
		vec3 nc = projPos.xyz / projPos.w;

		float u = nc.x * 0.5f + 0.5f;
		float v = nc.y * 0.5f + 0.5f;

		vec2 sampleStep = vec2(1.0f / (2.0f * 1024.0f), 1.0f / (2.0f * 1024.0f)) * 1.5f;
		vec2 sampleLocations[9];
		sampleLocations[0] = vec2(0.0f, 0.0f);
		sampleLocations[1] = sampleStep;
		sampleLocations[2] = -sampleStep;
		sampleLocations[3] = vec2(sampleStep.x, -sampleStep.y);
		sampleLocations[4] = vec2(-sampleStep.x, sampleStep.y);

		sampleLocations[5] = vec2(0.0f, sampleStep.y);
		sampleLocations[6] = vec2(0.0f, -sampleStep.y);
		sampleLocations[7] = vec2(sampleStep.x, 0.0f);
		sampleLocations[8] = vec2(-sampleStep.x, 0.0f);

		float visibleSamples = 0.0f;
		float numSamples = 0.0f;

		float bias = vRadius * 2.0f;

		for(int j = 0; j < 9; j++) {
			vec4 depthMapValue = texture(uShadowMap[i], vec2(u, v) + sampleLocations[j]);

			float linearDepthFromSM = depthMapValue.x + bias;
			float linearDepthFromViewer = distanceToLight;

			if(linearDepthFromSM > linearDepthFromViewer) {
				visibleSamples += 1.0f;
			}

			numSamples += 1.0f;
		}

		float visibility = visibleSamples / numSamples;

		if(u < 0.0f || u > 1.0f || v < 0.0f || v > 1.0f || nc.x < -1.0f || nc.x > 1.0f || nc.y < -1.0f || nc.y > 1.0f || nc.z < -1.0f || nc.z > 1.0f) {
			// vColor = vec3(0.0, 0.0, 0.2);
		} else {
			// vColor = vec3(1.0, 1.0, 1.0) * visibility + vec3(1.0, 1.0, 1.0) * vec3(0.5, 0.0, 0.0) * (1.0 - visibility);
			vColor = vColor * visibility + vColor * uShadowColor * (1.0f - visibility);
		}
	}

#endif
}
