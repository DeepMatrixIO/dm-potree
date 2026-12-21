// GPU side of the segment_distance mode: one RGBA32F data texture holds every
// segment (uploaded once per setSegmentDistance) followed by the per-node
// segment index lists (appended as nodes are first resolved). A draw then
// sends only a few per-node uniforms instead of the node's segments.
//
// Texture layout, TEXTURE_WIDTH texels per row:
//   segment i:     texel 2i = (a - origin, 0), texel 2i + 1 = (b - origin, 0)
//   hash grid:     from `gridSlotTexel`, one slot per texel (cx, cy, start, count),
//                  then from `gridIndexTexel` the cells' segment indices, 4 per texel
//                  (see hashGrid.js); read by nodes over maxSegmentsPerNode
//   a node's list: from texel `indexTexel`, 2 entries per texel, each
//                  (segment index, distance from the node centre), nearest first
// Segments are stored relative to state.origin (f64 on the CPU), and each node
// gets a node-local → segment-frame matrix built in f64, so 32-bit floats only
// ever hold corridor-sized values.

import {Box3, ClampToEdgeWrapping, DataTexture, FloatType, Matrix4, NearestFilter, RGBAFormat, Vector3} from 'three';

import {pointSegmentDistanceSq} from './bands.js';
import {countSegmentDistanceNode, resetSegmentDistanceStats} from './stats.js';

export const SEGMENT_DISTANCE_TEXTURE_WIDTH = 1024;
// 4096 rows of 1024 texels: past this the lists are rebuilt from scratch.
const MAX_ROWS = 4096;

const _center = new Vector3();
const _box = new Box3();
const NO_OCTANT_BANDS = new Int32Array(8).fill(-1);
const _identity = new Matrix4();
const _toSegmentFrame = new Matrix4();
const _nodeToSegment = new Matrix4();

/** Whether this draw colours by segment distance: the full mode, or the overlay. */
export function segmentDistanceOn(material, modeName) {
	return material.activeAttributeName === modeName
		|| !!(material.segmentDistance && material.segmentDistance.overlay);
}

/** The material holding the segment-distance data for this draw; some passes draw with a copy. */
export function segmentDistanceOwner(material, octree) {
	if (material.segmentDistance) return material;
	if (octree.material && octree.material.segmentDistance) return octree.material;
	return null;
}

export class SegmentDistanceGpuData {

	constructor() {
		this.texture = createTexture(new Float32Array(SEGMENT_DISTANCE_TEXTURE_WIDTH * 4), 1);
		this.generation = 0;
		this.cursor = 0; // next free texel
	}

	/** Uploads the state's segments and hash grid, and drops every node list. */
	reset(state) {
		const s = state.allSegments, o = state.origin, grid = state.hashGrid;
		const n = s.length / 6;
		this.generation++;
		this.gridSlotTexel = 2 * n;
		this.gridIndexTexel = this.gridSlotTexel + grid.slots.length / 4;
		this.segmentTexels = this.gridIndexTexel + Math.ceil(grid.indices.length / 4);
		this.cursor = 0;
		this.ensure(this.segmentTexels);
		const data = this.texture.image.data;
		for (let i = 0;i < n;i++) {
			const t = 8 * i;
			data[t] = s[6 * i] - o[0];
			data[t + 1] = s[6 * i + 1] - o[1];
			data[t + 2] = s[6 * i + 2] - o[2];
			data[t + 4] = s[6 * i + 3] - o[0];
			data[t + 5] = s[6 * i + 4] - o[1];
			data[t + 6] = s[6 * i + 5] - o[2];
		}
		data.set(grid.slots, 4 * this.gridSlotTexel);
		data.set(grid.indices, 4 * this.gridIndexTexel);
		this.cursor = this.segmentTexels;
		this.texture.needsUpdate = true;
	}

	/**
	 * Appends a node's list: segment indices with their distances from the node
	 * centre, nearest first. Returns the first texel, or -1 if the texture is full.
	 */
	allocate(indices, distances) {
		const texels = Math.ceil(indices.length / 2);
		if (!this.ensure(this.cursor + texels)) {
			return -1;
		}
		const start = this.cursor;
		const data = this.texture.image.data;
		for (let k = 0;k < indices.length;k++) {
			data[4 * start + 2 * k] = indices[k];
			data[4 * start + 2 * k + 1] = distances[k];
		}
		this.cursor += texels;
		this.texture.needsUpdate = true;
		return start;
	}

	/** Drops the node lists but keeps the segments; nodes resolve again. */
	clearLists() {
		this.generation++;
		this.cursor = this.segmentTexels || 0;
	}

	ensure(texels) {
		const rowsNeeded = Math.ceil(texels / SEGMENT_DISTANCE_TEXTURE_WIDTH) || 1;
		const image = this.texture.image;
		if (rowsNeeded <= image.height) return true;
		if (rowsNeeded > MAX_ROWS) return false;
		let rows = image.height;
		while (rows < rowsNeeded) rows *= 2;
		const data = new Float32Array(SEGMENT_DISTANCE_TEXTURE_WIDTH * 4 * Math.min(rows, MAX_ROWS));
		data.set(image.data);
		this.texture.image = {data, width: SEGMENT_DISTANCE_TEXTURE_WIDTH, height: Math.min(rows, MAX_ROWS)};
		this.texture.needsUpdate = true;
		return true;
	}

	dispose() {
		this.texture.dispose();
	}
}

function createTexture(data, height) {
	const texture = new DataTexture(data, SEGMENT_DISTANCE_TEXTURE_WIDTH, height, RGBAFormat, FloatType);
	texture.minFilter = NearestFilter;
	texture.magFilter = NearestFilter;
	texture.wrapS = ClampToEdgeWrapping;
	texture.wrapT = ClampToEdgeWrapping;
	texture.generateMipmaps = false;
	texture.flipY = false;
	texture.unpackAlignment = 1;
	texture.needsUpdate = true;
	return texture;
}

// Per-node uniforms: node-to-segment matrix, band, count, list offset, centre, octant bands and split point.
const NODE_UNIFORM_FLOATS = 16 + 3 + 3 + 8 + 3;

/**
 * Resolves every node of this draw before textures are uploaded, so lists
 * appended now reach the GPU in the same frame. Fills the owner's stats.
 */
export function prepareSegmentDistance(octree, nodes, owner) {
	const state = owner.segmentDistance;
	const gpu = owner.segmentDistanceGpu;
	const resolver = owner.segmentDistanceResolver;
	const stats = owner.segmentDistanceStats = resetSegmentDistanceStats(owner.segmentDistanceStats);
	const started = performance.now();
	const uploadsBefore = gpu.texture.version;
	if (!resolveAll(octree, nodes, state, gpu, resolver, stats)) {
		// Texture full: drop every list and resolve this draw's nodes again.
		gpu.clearLists();
		resetSegmentDistanceStats(stats);
		resolveAll(octree, nodes, state, gpu, resolver, stats);
	}
	stats.resolveMs = performance.now() - started;
	stats.uploadedFloats = nodes.length * NODE_UNIFORM_FLOATS
		+ (gpu.texture.version !== uploadsBefore ? gpu.texture.image.data.length : 0);
}

/** False when the texture ran out of room for a node's list. */
function resolveAll(octree, nodes, state, gpu, resolver, stats) {
	for (const node of nodes) {
		let resolved = cachedResolution(node, state, gpu);
		if (!resolved) {
			resolved = resolveNode(octree, node, state, gpu, resolver);
			if (resolved.indexTexel < 0) {
				return false;
			}
			stats.resolvedNodes++;
		}
		countSegmentDistanceNode(stats, resolved);
	}
	return true;
}

function cachedResolution(node, state, gpu) {
	const cached = node._segmentDistance;
	const matrix = node.sceneNode ? node.sceneNode.matrixWorld : _identity;
	if (cached && cached.state === state && cached.generation === gpu.generation
		&& sameMatrix(cached.matrix, matrix.elements)) {
		return cached;
	}
	return null;
}

function resolveNode(octree, node, state, gpu, resolver) {
	const sceneMatrix = node.sceneNode ? node.sceneNode.matrixWorld : _identity;
	const sphere = node.getBoundingSphere ? node.getBoundingSphere() : node.boundingSphere;
	let center, radius;
	if (sphere) {
		_center.copy(sphere.center).applyMatrix4(octree.matrixWorld);
		center = [_center.x, _center.y, _center.z];
		radius = sphere.radius * octree.matrixWorld.getMaxScaleOnAxis();
	} else {
		_center.setFromMatrixPosition(sceneMatrix);
		center = [_center.x, _center.y, _center.z];
		radius = Infinity;
	}

	const box = worldBox(node, octree);
	const res = resolver(node, {center, radius, box, spacing: nodeSpacing(node, octree), state, octree});
	const band = res.band;
	const indices = band < 0 ? (res.indices || []) : [];
	// Over the cap (or a custom resolver's list is): each point uses the hash grid.
	const useGrid = band < 0 && (!!res.capped || indices.length > state.maxSegmentsPerNode);

	const list = useGrid ? {indices: [], distances: []} : nearestFirst(indices, center, state.allSegments);
	const indexTexel = list.indices.length > 0 ? gpu.allocate(list.indices, list.distances) : 0;

	// node local → segment frame: translate(-origin) · sceneMatrix, in f64.
	const o = state.origin;
	_toSegmentFrame.makeTranslation(-o[0], -o[1], -o[2]);
	_nodeToSegment.multiplyMatrices(_toSegmentFrame, sceneMatrix);

	const resolved = {
		state,
		generation: gpu.generation,
		matrix: Float64Array.from(sceneMatrix.elements),
		nodeToSegment: Float32Array.from(_nodeToSegment.elements),
		centerInSegmentFrame: Float32Array.of(center[0] - o[0], center[1] - o[1], center[2] - o[2]),
		octantBands: band < 0 && res.octantBands ? Int32Array.from(res.octantBands) : NO_OCTANT_BANDS,
		// Octant split point in the segment frame (the box centre); unused without octant bands.
		boxMidInSegmentFrame: box
			? Float32Array.of((box.min[0] + box.max[0]) / 2 - o[0], (box.min[1] + box.max[1]) / 2 - o[1], (box.min[2] + box.max[2]) / 2 - o[2])
			: Float32Array.of(0, 0, 0),
		band,
		// -1: look each point up in the hash grid
		count: useGrid ? -1 : list.indices.length,
		indexTexel,
		capped: useGrid,
	};
	node._segmentDistance = resolved;
	return resolved;
}

/** Typical distance between the node's points, m: the octree spacing halves per level. */
function nodeSpacing(node, octree) {
	const spacing = octree.pcoGeometry && octree.pcoGeometry.spacing;
	if (!(spacing > 0) || !node.getLevel) {
		return 0;
	}
	return spacing * octree.matrixWorld.getMaxScaleOnAxis() / Math.pow(2, node.getLevel());
}

/** The node's world AABB, or null when it has none. */
function worldBox(node, octree) {
	const box = node.getBoundingBox ? node.getBoundingBox() : node.boundingBox;
	if (!box) {
		return null;
	}
	_box.copy(box).applyMatrix4(octree.matrixWorld);
	return {min: [_box.min.x, _box.min.y, _box.min.z], max: [_box.max.x, _box.max.y, _box.max.z]};
}

/**
 * Sorts a node's segments by distance from its centre. The shader stops once
 * dc - |p - centre| reaches the best distance so far: no later segment can be
 * closer to p.
 */
export function nearestFirst(indices, center, segments) {
	const entries = indices.map((i) => ({i, dc: Math.sqrt(pointSegmentDistanceSq(center[0], center[1], center[2], segments, i))}));
	entries.sort((a, b) => a.dc - b.dc);
	return {indices: entries.map((e) => e.i), distances: entries.map((e) => e.dc)};
}

function sameMatrix(cached, elements) {
	for (let i = 0;i < 16;i++) {
		if (cached[i] !== elements[i]) {
			return false;
		}
	}
	return true;
}

/** Hash-grid uniforms, the same for every node of a draw. */
export function applySegmentDistanceGridUniforms(shader, owner) {
	const gpu = owner.segmentDistanceGpu, grid = owner.segmentDistance.hashGrid;
	shader.setUniform1f("uSegDistCellSize", grid.cellSize);
	shader.setUniform1i("uSegDistHashMask", grid.hashMask);
	shader.setUniform1i("uSegDistGridSlotTexel", gpu.gridSlotTexel);
	shader.setUniform1i("uSegDistGridIndexTexel", gpu.gridIndexTexel);
}

/** Per-node uniforms for one draw; `resolved` comes from prepareSegmentDistance. */
export function applySegmentDistanceNodeUniforms(gl, shader, resolved) {
	shader.setUniform1i("uDistNodeBand", resolved.band);
	shader.setUniform1i("uSegDistSegmentCount", resolved.count);
	shader.setUniform1i("uSegDistIndexTexel", resolved.indexTexel);
	const l = shader.uniformLocations["uSegDistNodeToSegment"];
	if (l) {
		gl.uniformMatrix4fv(l, false, resolved.nodeToSegment);
	}
	const lCenter = shader.uniformLocations["uSegDistNodeCenter"];
	if (lCenter) {
		gl.uniform3fv(lCenter, resolved.centerInSegmentFrame);
	}
	const lOctants = shader.uniformLocations["uSegDistOctantBands[0]"];
	if (lOctants) {
		gl.uniform1iv(lOctants, resolved.octantBands);
	}
	const lMid = shader.uniformLocations["uSegDistBoxMid"];
	if (lMid) {
		gl.uniform3fv(lMid, resolved.boxMidInSegmentFrame);
	}
}
