import {
	Box3,
	Color,
	DoubleSide,
	Mesh,
	MeshBasicMaterial,
	Object3D,
	Shape,
	ShapeGeometry,
	SphereGeometry,
	Vector2,
	Vector3,
} from 'three';
import { Line2 } from '../lines/Line2.js';
import { LineGeometry } from '../lines/LineGeometry.js';
import { LineMaterial } from '../lines/LineMaterial.js';

function yieldToMain() {
	return new Promise((resolve) => {
		if (typeof requestAnimationFrame === 'function') {
			requestAnimationFrame(() => resolve());
		} else {
			setTimeout(resolve, 0);
		}
	});
}

function normalizeStyle(style = {}) {
	return {
		color: style.color ?? '#38bdf8',
		lineWidth: style.lineWidth ?? 3,
		fillColor: style.fillColor ?? style.color ?? '#38bdf8',
		fillOpacity: style.fillOpacity ?? 0.22,
		showFill: style.showFill ?? true,
		pointSize: style.pointSize ?? 1.5,
		opacity: style.opacity ?? 1.0,
		visible: style.visible ?? true,
		elevation: style.elevation ?? 0,
	};
}

/**
 * Queryable and dynamically stylable 3D GeoJSON layer for Potree scenes.
 */
export class GeoJSONLayer extends Object3D {
	constructor(options = {}) {
		super();
		this.type = 'GeoJSONLayer';
		this.name = options.name || 'GeoJSONLayer';
		this.sourceUrl = options.sourceUrl || null;
		this.defaultStyle = normalizeStyle(options.style);
		this.items = [];
		this._resolution = new Vector2(
			typeof window !== 'undefined' ? window.innerWidth : 1280,
			typeof window !== 'undefined' ? window.innerHeight : 720
		);
		this._viewer = null;
		this._onViewerUpdate = null;
	}

	/**
	 * Attach to a Potree Viewer so LineMaterial resolutions stay synced automatically.
	 */
	attach(viewer) {
		if (!viewer) return this;
		if (this._viewer === viewer) return this;
		if (this._viewer) this.detach();

		this._viewer = viewer;
		viewer.scene.scene.add(this);

		this._onViewerUpdate = () => {
			if (!this._viewer?.renderer) return;
			const size = this._viewer.renderer.getSize(new Vector2());
			if (size.x !== this._resolution.x || size.y !== this._resolution.y) {
				this.setResolution(size.x, size.y);
			}
		};
		viewer.addEventListener('update', this._onViewerUpdate);
		this._onViewerUpdate();
		return this;
	}

	detach() {
		if (!this._viewer) return this;
		if (this._onViewerUpdate) {
			this._viewer.removeEventListener('update', this._onViewerUpdate);
			this._onViewerUpdate = null;
		}
		this._viewer.scene.scene.remove(this);
		this._viewer = null;
		return this;
	}

	getFeatures() {
		return this.items;
	}

	getById(id) {
		return this.items.find((item) => item.id === id) || null;
	}

	/**
	 * Query loaded feature items by predicate function or key-value filter object.
	 *
	 * Examples:
	 *   layer.query({ attr1: '5' })
	 *   layer.query({ attr1: ['3', '4', '5'] })
	 *   layer.query(item => Number(item.properties.attr1) > 10)
	 */
	query(filter) {
		if (!filter) return [...this.items];
		if (typeof filter === 'function') {
			return this.items.filter((item, idx) => filter(item, idx));
		}
		if (typeof filter === 'object') {
			const entries = Object.entries(filter);
			return this.items.filter((item) => {
				const props = item.properties || {};
				return entries.every(([key, expected]) => {
					const actual = props[key];
					if (Array.isArray(expected)) {
						return expected.some((v) => String(actual) === String(v));
					}
					if (expected instanceof RegExp) {
						return expected.test(String(actual ?? ''));
					}
					if (typeof expected === 'function') {
						return Boolean(expected(actual, item));
					}
					return String(actual) === String(expected);
				});
			});
		}
		return [];
	}

	getByProperty(key, value) {
		return this.query({ [key]: value });
	}

	getPropertyKeys() {
		const keys = new Set();
		for (const item of this.items) {
			if (item.properties) {
				for (const k of Object.keys(item.properties)) keys.add(k);
			}
		}
		return Array.from(keys);
	}

	getUniqueValues(key) {
		const vals = new Set();
		for (const item of this.items) {
			if (item.properties && item.properties[key] !== undefined) {
				vals.add(item.properties[key]);
			}
		}
		return Array.from(vals);
	}

	/**
	 * Update style on all items or on a queried subset of items.
	 */
	setStyle(style = {}, targetItems = null) {
		const list = targetItems ? (Array.isArray(targetItems) ? targetItems : [targetItems]) : this.items;

		for (const item of list) {
			if (!item) continue;

			if (style.visible !== undefined) {
				item.visible = Boolean(style.visible);
				item.object.visible = item.visible;
			}

			if (style.color !== undefined) {
				const c = new Color(style.color);
				for (const mat of item.outlineMaterials) {
					mat.color.copy(c);
				}
				for (const mat of item.pointMaterials) {
					mat.color.copy(c);
				}
			}

			if (style.lineWidth !== undefined) {
				const lw = Number(style.lineWidth);
				for (const mat of item.outlineMaterials) {
					mat.linewidth = lw;
				}
			}

			if (style.opacity !== undefined) {
				const op = Number(style.opacity);
				for (const mat of item.outlineMaterials) {
					mat.opacity = op;
					mat.transparent = op < 1;
				}
				for (const mat of item.pointMaterials) {
					mat.opacity = op;
					mat.transparent = op < 1;
				}
			}

			if (style.fillColor !== undefined) {
				const fc = new Color(style.fillColor);
				for (const mat of item.fillMaterials) {
					mat.color.copy(fc);
				}
			}

			if (style.fillOpacity !== undefined) {
				const fo = Number(style.fillOpacity);
				for (const mat of item.fillMaterials) {
					mat.opacity = fo;
					mat.transparent = fo < 1;
				}
			}

			if (style.showFill !== undefined) {
				const sf = Boolean(style.showFill);
				for (const mesh of item.fillMeshes) {
					mesh.visible = sf;
				}
			}

			if (style.pointSize !== undefined) {
				const ps = Number(style.pointSize);
				for (const mesh of item.pointMeshes) {
					mesh.scale.setScalar(ps);
				}
			}

			if (style.elevation !== undefined) {
				const dz = Number(style.elevation) - item.baseElevation;
				item.object.position.z = dz;
			}
		}

		return list.length;
	}

	resetStyle(targetItems = null) {
		return this.setStyle(this.defaultStyle, targetItems);
	}

	setElevation(z) {
		const nextZ = Number(z);
		for (const item of this.items) {
			item.object.position.z = nextZ - item.baseElevation;
		}
		return this;
	}

	setResolution(width, height) {
		this._resolution.set(width, height);
		for (const item of this.items) {
			for (const mat of item.outlineMaterials) {
				mat.resolution.set(width, height);
			}
		}
		return this;
	}

	getBoundingBox(targetItems = null) {
		const list = targetItems ? (Array.isArray(targetItems) ? targetItems : [targetItems]) : this.items;
		const box = new Box3();
		for (const item of list) {
			if (item.bbox && !item.bbox.isEmpty()) {
				const shifted = item.bbox.clone();
				shifted.min.z += item.object.position.z;
				shifted.max.z += item.object.position.z;
				box.union(shifted);
			}
		}
		return box;
	}

	dispose() {
		this.detach();
		for (const item of this.items) {
			item.object.traverse((child) => {
				if (child.geometry) child.geometry.dispose();
				if (child.material) {
					if (Array.isArray(child.material)) {
						child.material.forEach((m) => m.dispose());
					} else {
						child.material.dispose();
					}
				}
			});
		}
		this.items = [];
		this.clear();
	}
}

/**
 * Asynchronous, non-blocking GeoJSON loader for Potree.
 * Builds per-feature Three.js objects in time-sliced chunks so the UI remains responsive.
 */
export class GeoJSONLoader {
	constructor(options = {}) {
		this.transform = options.transform || null;
		this.chunkBudgetMs = options.chunkBudgetMs ?? 8;
	}

	/**
	 * Load a GeoJSON file from URL (or parse a pre-fetched GeoJSON object) asynchronously.
	 *
	 * @param {string|object} source URL to a .geojson file or a GeoJSON object
	 * @param {object} [options]
	 * @param {object} [options.style] Default style ({ color, lineWidth, fillColor, fillOpacity, showFill, pointSize, elevation })
	 * @param {object} [options.transform] Optional proj4 transform `{ forward: ([x, y]) => [x, y] }`
	 * @param {number} [options.elevation=0] Default Z value when coordinates are 2D
	 * @param {function} [options.onProgress] Progress callback `({ loaded, total, percent, phase })`
	 * @param {AbortSignal} [options.signal] Optional AbortSignal to cancel loading
	 * @param {object} [options.viewer] Optional Potree Viewer to attach to automatically
	 * @returns {Promise<GeoJSONLayer>}
	 */
	async load(source, options = {}) {
		const signal = options.signal;
		const onProgress = options.onProgress;
		const transform = options.transform || this.transform || { forward: (v) => v };
		const style = normalizeStyle({
			...options.style,
			elevation: options.elevation ?? options.style?.elevation ?? 0,
		});

		let geojson;
		let sourceUrl = null;

		if (typeof source === 'string') {
			sourceUrl = source;
			if (onProgress) onProgress({ loaded: 0, total: 0, percent: 0, phase: 'fetching' });
			const response = await fetch(source, { signal });
			if (!response.ok) {
				throw new Error(`Failed to fetch GeoJSON "${source}": ${response.status} ${response.statusText}`);
			}
			geojson = await response.json();
		} else {
			geojson = source;
		}

		if (signal?.aborted) {
			throw new DOMException('GeoJSON load aborted', 'AbortError');
		}

		const features = this._extractFeatures(geojson);
		const total = features.length;

		const layer = new GeoJSONLayer({
			name: options.name || geojson?.name || (sourceUrl ? sourceUrl.split('/').pop() : 'GeoJSON'),
			sourceUrl,
			style,
		});

		let chunkStart = performance.now();

		for (let i = 0; i < total; i++) {
			if (signal?.aborted) {
				layer.dispose();
				throw new DOMException('GeoJSON load aborted', 'AbortError');
			}

			const feature = features[i];
			const item = this._buildFeatureItem(feature, i, style, transform, layer._resolution);
			if (item) {
				layer.items.push(item);
				layer.add(item.object);
			}

			if (performance.now() - chunkStart >= this.chunkBudgetMs || i === total - 1) {
				if (onProgress) {
					onProgress({
						loaded: i + 1,
						total,
						percent: total > 0 ? Math.round(((i + 1) / total) * 100) : 100,
						phase: 'building',
					});
				}
				if (i < total - 1) {
					await yieldToMain();
					chunkStart = performance.now();
				}
			}
		}

		if (options.viewer) {
			layer.attach(options.viewer);
		}

		if (onProgress) {
			onProgress({ loaded: total, total, percent: 100, phase: 'done' });
		}

		return layer;
	}

	_extractFeatures(geojson) {
		if (!geojson) return [];
		if (geojson.type === 'FeatureCollection' && Array.isArray(geojson.features)) {
			return geojson.features;
		}
		if (geojson.type === 'Feature') {
			return [geojson];
		}
		if (geojson.type && geojson.coordinates) {
			return [{ type: 'Feature', properties: {}, geometry: geojson }];
		}
		return [];
	}

	_projectCoord(coord, transform, defaultZ) {
		const xy = transform.forward([coord[0], coord[1]]);
		const z = coord.length >= 3 && Number.isFinite(coord[2]) ? coord[2] : defaultZ;
		return [xy[0], xy[1], z];
	}

	_buildFeatureItem(feature, index, style, transform, resolution) {
		const geom = feature?.geometry;
		if (!geom || !geom.type) return null;

		const group = new Object3D();
		const id = feature.id ?? feature.properties?.id ?? `feature_${index}`;
		group.name = String(id);

		const outlineMaterials = [];
		const fillMaterials = [];
		const fillMeshes = [];
		const pointMaterials = [];
		const pointMeshes = [];
		const bbox = new Box3();

		const addPoint = (coord) => {
			const [x, y, z] = this._projectCoord(coord, transform, style.elevation);
			const sg = new SphereGeometry(1, 16, 16);
			const sm = new MeshBasicMaterial({
				color: new Color(style.color),
				transparent: style.opacity < 1,
				opacity: style.opacity,
			});
			const mesh = new Mesh(sg, sm);
			mesh.position.set(x, y, z);
			mesh.scale.setScalar(style.pointSize);
			group.add(mesh);
			pointMaterials.push(sm);
			pointMeshes.push(mesh);
			bbox.expandByPoint(new Vector3(x, y, z));
		};

		const addLineCoords = (coords) => {
			if (!coords || coords.length < 2) return;
			const projected = coords.map((c) => this._projectCoord(c, transform, style.elevation));
			const min = new Vector3(Infinity, Infinity, Infinity);
			for (const [x, y, z] of projected) {
				if (x < min.x) min.x = x;
				if (y < min.y) min.y = y;
				if (z < min.z) min.z = z;
				bbox.expandByPoint(new Vector3(x, y, z));
			}

			const flat = [];
			for (let i = 0; i < projected.length; i++) {
				flat.push(projected[i][0] - min.x, projected[i][1] - min.y, projected[i][2] - min.z);
			}

			const lineGeo = new LineGeometry();
			lineGeo.setPositions(flat);

			const lineMat = new LineMaterial({
				color: new Color(style.color),
				linewidth: style.lineWidth,
				resolution: resolution.clone(),
				transparent: style.opacity < 1,
				opacity: style.opacity,
			});

			const line = new Line2(lineGeo, lineMat);
			line.computeLineDistances();
			line.position.copy(min);
			group.add(line);
			outlineMaterials.push(lineMat);
		};

		const addPolygonRings = (rings) => {
			if (!rings || rings.length === 0) return;

			// Outlines for outer ring and any holes
			for (const ring of rings) {
				addLineCoords(ring);
			}

			// Filled polygon mesh (localized to outer ring's min to avoid float32 UTM jitter)
			const outer = rings[0];
			if (!outer || outer.length < 3) return;

			const projOuter = outer.map((c) => this._projectCoord(c, transform, style.elevation));
			const min = new Vector3(Infinity, Infinity, Infinity);
			for (const [x, y, z] of projOuter) {
				if (x < min.x) min.x = x;
				if (y < min.y) min.y = y;
				if (z < min.z) min.z = z;
			}

			const shape = new Shape(projOuter.map(([x, y]) => new Vector2(x - min.x, y - min.y)));
			for (let r = 1; r < rings.length; r++) {
				const holeCoords = rings[r].map((c) => this._projectCoord(c, transform, style.elevation));
				if (holeCoords.length >= 3) {
					shape.holes.push(new Shape(holeCoords.map(([x, y]) => new Vector2(x - min.x, y - min.y))));
				}
			}

			const fillGeo = new ShapeGeometry(shape);
			const fillMat = new MeshBasicMaterial({
				color: new Color(style.fillColor),
				transparent: style.fillOpacity < 1,
				opacity: style.fillOpacity,
				side: DoubleSide,
				depthWrite: false,
			});
			const fillMesh = new Mesh(fillGeo, fillMat);
			fillMesh.position.copy(min);
			fillMesh.visible = style.showFill;
			group.add(fillMesh);
			fillMaterials.push(fillMat);
			fillMeshes.push(fillMesh);
		};

		switch (geom.type) {
			case 'Point':
				addPoint(geom.coordinates);
				break;
			case 'MultiPoint':
				for (const c of geom.coordinates) addPoint(c);
				break;
			case 'LineString':
				addLineCoords(geom.coordinates);
				break;
			case 'MultiLineString':
				for (const line of geom.coordinates) addLineCoords(line);
				break;
			case 'Polygon':
				addPolygonRings(geom.coordinates);
				break;
			case 'MultiPolygon':
				for (const poly of geom.coordinates) addPolygonRings(poly);
				break;
			default:
				return null;
		}

		group.visible = style.visible;

		return {
			id,
			index,
			feature,
			properties: feature.properties || {},
			geometryType: geom.type,
			object: group,
			outlineMaterials,
			fillMaterials,
			fillMeshes,
			pointMaterials,
			pointMeshes,
			bbox,
			baseElevation: style.elevation,
			visible: style.visible,
		};
	}
}
