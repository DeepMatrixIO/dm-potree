// Browser checks for the segment_distance colour mode (see segment_distance_test.html).
//
// 1. GPU vs CPU: the band function in pointcloud.vs, compiled as-is on the
//    GPU and run with transform feedback, against bandAt() on 1,000 points,
//    through the node list and through the hash grid.
// 2. Single-band nodes: on pointclouds/modified, every node the resolver
//    colours whole must agree with bandAt() on each of its real points.
// 3. Frame time with the mode on and off.

import {Vector3} from 'three';
import {Potree, Viewer, bandAt, SEGMENT_DISTANCE_MODE} from '../src/potree_module.js';
import {Shaders} from '../src/materials/shaders/index.js';
import {nearestFirst, SegmentDistanceGpuData, SEGMENT_DISTANCE_TEXTURE_WIDTH} from '../src/utils/segment_distance/gpu.js';
import {createSegmentDistanceState} from '../src/utils/segment_distance/state.js';

const results = {done: false, checks: []};
window.__segmentDistanceResults = results;
const reportEl = document.getElementById('report');

function report(name, pass, detail) {
	results.checks.push({name, pass, detail});
	const line = document.createElement('div');
	line.className = pass ? 'pass' : 'fail';
	line.textContent = `${pass ? 'PASS' : 'FAIL'} ${name}\n  ${detail}`;
	if (reportEl.textContent === 'running…') reportEl.textContent = '';
	reportEl.appendChild(line);
}

const THRESHOLDS = [1, 2, 3];
const COLORS = [[0.83, 0.18, 0.18], [0.98, 0.55, 0.0], [0.99, 0.85, 0.21], [0.26, 0.63, 0.28]];

function lcg(seed) {
	let s = seed >>> 0;
	return () => {
		s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
		return s / 4294967296;
	};
}

// ---------------------------------------------------------------------------
// 1. GPU band function vs bandAt

function gpuVsCpu() {
	const src = Shaders['pointcloud.vs'];
	const start = src.indexOf('#define SEGMENT_DISTANCE_MAX_BANDS');
	const end = src.indexOf('vec3 getSegmentDistanceColor()');
	if (start < 0 || end < 0) {
		report('GPU band function vs bandAt (1,000 points)', false, 'band function not found in pointcloud.vs');
		return;
	}
	const vs = `#version 300 es
precision highp float;
precision highp int;
in vec3 position;
out float vBand;
${src.slice(start, end)}
void main() {
	vBand = float(getSegmentDistanceBand());
	gl_Position = vec4(0.0, 0.0, 0.0, 1.0);
}`;
	const fs = `#version 300 es
precision highp float;
out vec4 c;
void main() { c = vec4(1.0); }`;

	const canvas = document.createElement('canvas');
	const gl = canvas.getContext('webgl2');
	const compile = (type, text) => {
		const s = gl.createShader(type);
		gl.shaderSource(s, text);
		gl.compileShader(s);
		if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
		return s;
	};
	const prog = gl.createProgram();
	gl.attachShader(prog, compile(gl.VERTEX_SHADER, vs));
	gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs));
	gl.transformFeedbackVaryings(prog, ['vBand'], gl.SEPARATE_ATTRIBS);
	gl.linkProgram(prog);
	if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
	gl.useProgram(prog);

	// Node-local frame: a few metres, as the renderer uploads them.
	const rng = lcg(42);
	const segCount = 12;
	const segs = new Float32Array(segCount * 6);
	for (let i = 0;i < segCount;i++) {
		const x = rng() * 20, y = rng() * 20, z = rng() * 6;
		segs.set([x, y, z, x + (rng() - 0.5) * 10, y + (rng() - 0.5) * 10, z + (rng() - 0.5) * 2], i * 6);
	}
	segs.set([3, 3, 3, 3, 3, 3], 0); // a zero-length segment
	const N = 1000;
	const pts = new Float32Array(N * 3);
	for (let i = 0;i < N;i++) pts.set([rng() * 24 - 2, rng() * 24 - 2, rng() * 8 - 1], i * 3);

	const u = (name) => gl.getUniformLocation(prog, name);
	const thr = new Float32Array(8); thr.set(THRESHOLDS);

	let mismatches = 0, nearBoundary = 0, checked = 0;
	// The same texture layout the renderer uses: segments, then one node list of all of them.
	const state = createSegmentDistanceState({segments: Float64Array.from(segs), thresholds: THRESHOLDS, colors: COLORS}, 1);
	const gpuData = new SegmentDistanceGpuData();
	gpuData.reset(state);
	// One node holding every point, centred in the point cloud, its list nearest first.
	const nodeCenter = [10, 10, 3];
	const list = nearestFirst(Array.from({length: segCount}, (_, i) => i), nodeCenter, state.segments);
	const listTexel = gpuData.allocate(list.indices, list.distances);
	const img = gpuData.texture.image;
	const tex = gl.createTexture();
	gl.activeTexture(gl.TEXTURE0);
	gl.bindTexture(gl.TEXTURE_2D, tex);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
	gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, SEGMENT_DISTANCE_TEXTURE_WIDTH, img.height, 0, gl.RGBA, gl.FLOAT, img.data);
	const o = state.origin;
	// Points are in world coordinates (identity node matrix); the segment frame is world minus origin.
	const nodeToSegment = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -o[0], -o[1], -o[2], 1]);

	for (const path of ['list', 'grid'])
	for (const minDistance of [0, 0.5]) {
		gl.uniform1f(u('uSegDistCellSize'), state.hashGrid.cellSize);
		gl.uniform1i(u('uSegDistHashMask'), state.hashGrid.hashMask);
		gl.uniform1i(u('uSegDistGridSlotTexel'), gpuData.gridSlotTexel);
		gl.uniform1i(u('uSegDistGridIndexTexel'), gpuData.gridIndexTexel);
		gl.uniform1fv(u('uSegDistThresholds[0]'), thr);
		gl.uniform1i(u('uSegDistThresholdCount'), THRESHOLDS.length);
		gl.uniform1f(u('uSegDistMinDistance'), minDistance);
		gl.uniform1i(u('uSegDistTexture'), 0);
		gl.uniformMatrix4fv(u('uSegDistNodeToSegment'), false, nodeToSegment);
		gl.uniform1i(u('uSegDistIndexTexel'), listTexel);
		gl.uniform3f(u('uSegDistNodeCenter'), nodeCenter[0] - o[0], nodeCenter[1] - o[1], nodeCenter[2] - o[2]);
		gl.uniform1i(u('uSegDistSegmentCount'), path === 'grid' ? -1 : segCount);
		gl.uniform1i(u('uDistNodeBand'), -1);
		gl.uniform1iv(u('uSegDistOctantBands[0]'), new Int32Array(8).fill(-1));

		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		const vbo = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
		gl.bufferData(gl.ARRAY_BUFFER, pts, gl.STATIC_DRAW);
		const loc = gl.getAttribLocation(prog, 'position');
		gl.enableVertexAttribArray(loc);
		gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);

		const out = gl.createBuffer();
		gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, out);
		gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER, N * 4, gl.STATIC_READ);
		const tf = gl.createTransformFeedback();
		gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf);
		gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, out);
		gl.enable(gl.RASTERIZER_DISCARD);
		gl.beginTransformFeedback(gl.POINTS);
		gl.drawArrays(gl.POINTS, 0, N);
		gl.endTransformFeedback();
		gl.disable(gl.RASTERIZER_DISCARD);
		gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
		const bands = new Float32Array(N);
		gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, out);
		gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER, 0, bands);

		const segs64 = Float64Array.from(segs);
		for (let i = 0;i < N;i++) {
			const p = [pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]];
			const cpu = bandAt(p, segs64, THRESHOLDS, minDistance);
			checked++;
			if (cpu !== bands[i]) {
				// float32 vs float64 can disagree within a hair of a threshold.
				if (nearAnyEdge(p, segs64, minDistance)) nearBoundary++;
				else mismatches++;
			}
		}
	}
	report('GPU band function vs bandAt (1,000 points × list / hash grid × minDistance 0 / 0.5)', mismatches === 0,
		`${checked} checked, ${mismatches} mismatches, ${nearBoundary} within 1e-4 m of a threshold`);
}

function nearAnyEdge(p, segs, minDistance) {
	const edges = [...THRESHOLDS, minDistance];
	for (let i = 0;i < segs.length / 6;i++) {
		const d = Math.sqrt(distSq(p, segs, i));
		if (edges.some((e) => Math.abs(d - e) < 1e-4)) return true;
	}
	return false;
}

function distSq(p, s, i) {
	const o = i * 6;
	const ab = [s[o + 3] - s[o], s[o + 4] - s[o + 1], s[o + 5] - s[o + 2]];
	const ap = [p[0] - s[o], p[1] - s[o + 1], p[2] - s[o + 2]];
	const l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
	const t = l2 > 0 ? Math.min(1, Math.max(0, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / l2)) : 0;
	return (ap[0] - t * ab[0]) ** 2 + (ap[1] - t * ab[1]) ** 2 + (ap[2] - t * ab[2]) ** 2;
}

// ---------------------------------------------------------------------------
// 2 + 3. Viewer on pointclouds/modified

async function viewerChecks() {
	window.Potree = new Potree();
	const viewer = new Viewer(document.getElementById('potree_render_area'));
	window.viewer = viewer;
	viewer.setEDLEnabled(false);
	viewer.setPointBudget(1_000_000);

	const pc = await new Promise((resolve, reject) => {
		Potree.loadPointCloud('./pointclouds/modified/metadata.json', 'modified', (e) => {
			if (e && e.pointcloud) resolve(e.pointcloud); else reject(new Error('load failed'));
		});
	});
	viewer.scene.addPointCloud(pc);
	viewer.fitToScreen();
	await frames(30);

	// "Conductors": catenary-like polylines over the cloud, in world coordinates.
	const box = pc.pcoGeometry.tightBoundingBox || pc.boundingBox;
	const min = new Vector3().copy(box.min).applyMatrix4(pc.matrixWorld);
	const max = new Vector3().copy(box.max).applyMatrix4(pc.matrixWorld);
	const segs = [];
	const lines = 3, samples = 60;
	for (let l = 0;l < lines;l++) {
		const y = min.y + (max.y - min.y) * (0.25 + 0.25 * l);
		const zTop = min.z + 9 + l;
		let prev = null;
		for (let k = 0;k <= samples;k++) {
			const t = k / samples;
			const p = [min.x + (max.x - min.x) * t, y, zTop - 4 * Math.sin(Math.PI * t)];
			if (prev) segs.push(...prev, ...p);
			prev = p;
		}
	}
	const segments = new Float64Array(segs);

	// Frame time, mode off.
	const off = await timeFrames(viewer, 60);

	const query = new URLSearchParams(location.search);
	const maxSegmentsPerNode = Number(query.get("maxSegs")) || 64;
	// ?overlay=1: keep the cloud's own colouring, recolour only points within a threshold.
	const overlay = query.get("overlay") === "1";
	// ?simplify=0.02: merge nearly straight runs (see simplifyTolerance).
	const simplifyTolerance = Number(query.get("simplify")) || 0;
	// ?coarse=0.1: coarsest tolerance for nodes with sparse points (see coarseSimplifyTolerance).
	const coarseSimplifyTolerance = Math.max(simplifyTolerance, Number(query.get("coarse")) || 0);
	// ?maxPointSize=2: cap the size of coloured points, px.
	const maxPointSize = Number(query.get("maxPointSize")) || 0;
	pc.material.setSegmentDistance({segments, thresholds: THRESHOLDS, colors: COLORS, minDistance: 0.5, maxSegmentsPerNode, simplifyTolerance, coarseSimplifyTolerance, maxPointSize, overlay});
	if (!overlay) pc.material.activeAttributeName = SEGMENT_DISTANCE_MODE;

	const errors = [];
	const onError = (e) => errors.push(String(e.message || e.reason || e));
	window.addEventListener('error', onError);
	window.addEventListener('unhandledrejection', onError);
	await frames(30);
	const on = await timeFrames(viewer, 60);

	report('shader compiles and renders with the mode on', errors.length === 0,
		errors.length ? errors.join('\n') : `${viewer.scene.pointclouds.length} cloud, no errors`);

	// Single-band nodes vs bandAt on their real points. Capped nodes are
	// per point through the hash grid (covered by the GPU check).
	let whole = 0, perPoint = 0, capped = 0, pointsChecked = 0, wrong = 0, unresolved = 0, outside = 0;
	const v = new Vector3();
	const c = new Vector3();
	let firstWrong = null;
	for (const node of pc.visibleNodes) {
		const r = node._segmentDistance;
		if (!r) { unresolved++; continue; }
		if (r.capped) capped++;
		if (r.band < 0) { perPoint++; continue; }
		whole++;
		const sphere = node.getBoundingSphere();
		c.copy(sphere.center).applyMatrix4(pc.matrixWorld);
		const pos = node.geometryNode.geometry.attributes.position;
		const step = Math.max(1, Math.floor(pos.count / 2000));
		for (let i = 0;i < pos.count;i += step) {
			v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(node.sceneNode.matrixWorld);
			pointsChecked++;
			if (v.distanceTo(c) > sphere.radius * 1.0001) outside++;
			const b = bandAt([v.x, v.y, v.z], segments, THRESHOLDS, 0.5);
			if (b !== r.band) {
				wrong++;
				if (!firstWrong) firstWrong = `node ${node.name}: band ${r.band} vs bandAt ${b} at (${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)}); sphere c (${c.x.toFixed(2)}, ${c.y.toFixed(2)}, ${c.z.toFixed(2)}) r ${sphere.radius.toFixed(2)}`;
			}
		}
	}
	report('single-band nodes agree with bandAt on pointclouds/modified',
		wrong === 0 && whole > 0 && unresolved === 0,
		`${whole} whole-node, ${perPoint} per-point, ${capped} of them over the cap (hash grid), ${unresolved} unresolved; ${pointsChecked} points checked, ${wrong} wrong, ${outside} outside their node sphere${firstWrong ? '\n  first: ' + firstWrong : ''}`);

	// Settled octants of per-point nodes vs bandAt on their real points.
	let octPoints = 0, octWrong = 0, octSettled = 0, octTotal = 0;
	for (const node of pc.visibleNodes) {
		const r = node._segmentDistance;
		if (!r || r.band >= 0) continue;
		octTotal += 8;
		octSettled += r.octantBands.filter((b) => b >= 0).length;
		const box = node.getBoundingBox().clone().applyMatrix4(pc.matrixWorld);
		const mid = box.getCenter(new Vector3());
		const pos = node.geometryNode.geometry.attributes.position;
		for (let i = 0;i < pos.count;i++) {
			v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(node.sceneNode.matrixWorld);
			const o = (v.x >= mid.x ? 1 : 0) + (v.y >= mid.y ? 2 : 0) + (v.z >= mid.z ? 4 : 0);
			if (r.octantBands[o] < 0) continue;
			octPoints++;
			if (bandAt([v.x, v.y, v.z], segments, THRESHOLDS, 0.5) !== r.octantBands[o]) octWrong++;
		}
	}
	report('settled octants agree with bandAt on pointclouds/modified', octWrong === 0 && octPoints > 0,
		`${octSettled}/${octTotal} octants settled; ${octPoints} points in them checked, ${octWrong} wrong`);

	report('frame time, mode off vs on', true,
		`off ${off.toFixed(2)} ms/frame, on ${on.toFixed(2)} ms/frame (${pc.visibleNodes.length} visible nodes; headless timings are indicative only)`);

	const st = pc.material.segmentDistanceStats;
	report('per-draw stats (material.segmentDistanceStats)', !!st && st.nodes > 0,
		st ? JSON.stringify(st) : 'no stats');

	window.removeEventListener('error', onError);
	window.removeEventListener('unhandledrejection', onError);
}

function frames(n) {
	return new Promise((resolve) => {
		const tick = () => (--n <= 0 ? resolve() : requestAnimationFrame(tick));
		requestAnimationFrame(tick);
	});
}

async function timeFrames(viewer, n) {
	// Render directly so the number reflects draw cost, not vsync.
	const gl = viewer.renderer.getContext();
	viewer.render();
	gl.finish();
	const t0 = performance.now();
	for (let i = 0;i < n;i++) viewer.render();
	gl.finish();
	return (performance.now() - t0) / n;
}

(async () => {
	try {
		gpuVsCpu();
	} catch (e) {
		report('GPU band function vs bandAt (1,000 points)', false, String(e.message || e));
	}
	try {
		await viewerChecks();
	} catch (e) {
		report('viewer checks', false, String(e.stack || e.message || e));
	}
	results.done = true;
})();
