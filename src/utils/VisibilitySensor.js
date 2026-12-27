import { Object3D, SpotLight, Color, Vector3, MathUtils } from 'three';
import { SpotLightHelper } from './SpotLightHelper.js';

function toVector3(val, fallback = null) {
	if (!val) return fallback ? fallback.clone() : new Vector3();
	if (val instanceof Vector3) return val.clone();
	if (Array.isArray(val)) return new Vector3(val[0] ?? 0, val[1] ?? 0, val[2] ?? 0);
	return new Vector3(val.x ?? 0, val.y ?? 0, val.z ?? 0);
}

function toRgb01(color) {
	const c = color instanceof Color ? color : new Color(color);
	return [c.r, c.g, c.b];
}

/**
 * High-level line-of-sight / visibility simulator for Potree point clouds.
 *
 * Encapsulates an internal shadow-casting frustum (SpotLight + SpotLightHelper)
 * and pointcloud shader uniforms (`uShadowMode`, `uLightColor`, `uShadowColor`)
 * so callers can configure visibility analysis without calling Three.js lighting APIs.
 */
export class VisibilitySensor extends Object3D {
	/**
	 * @param {object} [options]
	 * @param {object} [options.viewer]           Potree Viewer instance to attach to immediately.
	 * @param {Vector3|number[]|object} [options.position=[0,0,0]] Base XYZ observer position.
	 * @param {number} [options.heightOffset=0]   Vertical +Z offset above `position` (meters).
	 * @param {number} [options.yaw=0]            Horizontal heading in degrees (0..360).
	 * @param {number} [options.pitch=-35]        Vertical tilt in degrees (-89..89).
	 * @param {Vector3|number[]|object} [options.target] Optional world target to aim at instead of yaw/pitch.
	 * @param {number} [options.coneAngle=45]     Field-of-view cone angle in degrees (5..85).
	 * @param {number} [options.range=500]        Maximum visibility distance in scene units.
	 * @param {boolean} [options.showVisible=false]  Highlight visible (line-of-sight) points with `visibleColor`.
	 * @param {boolean} [options.showOccluded=true]  Tint occluded (shadowed) points with `occludedColor`.
	 * @param {string|number|Color} [options.visibleColor='#ffe899']  Color applied to visible points.
	 * @param {string|number|Color} [options.occludedColor='#990000'] Color tint applied to occluded points.
	 * @param {boolean} [options.showHelper=true] Show 3D wireframe frustum helper.
	 * @param {string|number|Color} [options.helperColor=0xff0000] Wireframe helper color.
	 * @param {boolean} [options.sharpShadows=false] Use NearestFilter + 1-tap crisp shadow sampling instead of 9-tap soft PCF.
	 * @param {boolean} [options.freezeShadowMap=false] Freeze shadow map updates when viewer camera moves (auto-refreshes when sensor moves).
	 * @param {number} [options.biasScale=2.0]    Depth bias multiplier on point radius (0..5).
	 * @param {boolean} [options.enabled=true]    Enable/disable visibility simulation.
	 */
	constructor(options = {}) {
		super();

		this.type = 'VisibilitySensor';
		this.name = options.name || 'VisibilitySensor';

		this._basePosition = toVector3(options.position, new Vector3(0, 0, 0));
		this._heightOffset = options.heightOffset ?? 0;
		this._yaw = options.yaw ?? 0;
		this._pitch = options.pitch ?? -35;
		this._coneAngle = options.coneAngle ?? 45;
		this._range = options.range ?? 500;

		this._showVisible = options.showVisible ?? options.castLight ?? false;
		this._showOccluded = options.showOccluded ?? options.castShadow ?? true;
		this._visibleColor = new Color(options.visibleColor ?? options.lightColor ?? '#ffe899');
		this._occludedColor = new Color(options.occludedColor ?? options.shadowColor ?? '#990000');
		this._showHelper = options.showHelper ?? true;
		this._sharpShadows = Boolean(options.sharpShadows ?? false);
		this._freezeShadowMap = Boolean(options.freezeShadowMap ?? false);
		this._biasScale = Number(options.biasScale ?? 2.0);
		this._enabled = options.enabled ?? true;

		// Internal SpotLight discovered automatically by Potree's EDLRenderer shadow pass
		this._light = new SpotLight();
		this._light.sharpShadows = this._sharpShadows;
		this._light.disableShadowUpdates = this._freezeShadowMap;
		this._light._shadowDirty = true;
		this._helper = new SpotLightHelper(this._light, new Color(options.helperColor ?? 0xff0000));
		this._helper.visible = this._showHelper;

		if (this._enabled) {
			this.add(this._light);
			this.add(this._helper);
		}

		this._viewer = null;
		this._onPointCloudAdded = () => this.applyShading();

		this._boundMeasure = null;
		this._boundMeasureHandler = null;

		this._syncGeometry();
		if (options.target) {
			this.lookAtTarget(options.target);
		}

		if (options.viewer) {
			this.attach(options.viewer);
		}
	}

	// --- Public read-only accessors ---
	get basePosition() { return this._basePosition.clone(); }
	get worldPosition() { return this._light.position.clone(); }
	get heightOffset() { return this._heightOffset; }
	get yaw() { return this._yaw; }
	get pitch() { return this._pitch; }
	get coneAngle() { return this._coneAngle; }
	get range() { return this._range; }
	get showVisible() { return this._showVisible; }
	get showOccluded() { return this._showOccluded; }
	get visibleColor() { return `#${this._visibleColor.getHexString()}`; }
	get occludedColor() { return `#${this._occludedColor.getHexString()}`; }
	get showHelper() { return this._showHelper; }
	get sharpShadows() { return this._sharpShadows; }
	get freezeShadowMap() { return this._freezeShadowMap; }
	get biasScale() { return this._biasScale; }
	get enabled() { return this._enabled; }

	/**
	 * Attach this sensor to a Potree Viewer so it renders in the scene and
	 * automatically configures uniforms for existing and future point clouds.
	 */
	attach(viewer) {
		if (!viewer) return this;
		if (this._viewer === viewer) return this;
		if (this._viewer) this.detach();

		this._viewer = viewer;
		viewer.scene.scene.add(this);
		viewer.scene.addEventListener('pointcloud_added', this._onPointCloudAdded);
		this.applyShading();
		return this;
	}

	/**
	 * Detach this sensor from its viewer and restore default pointcloud shading.
	 */
	detach() {
		if (!this._viewer) return this;
		this.unbindMeasure();
		this._viewer.scene.removeEventListener('pointcloud_added', this._onPointCloudAdded);
		this._viewer.scene.scene.remove(this);
		this._viewer = null;
		return this;
	}

	/**
	 * Clean up listeners and remove from scene.
	 */
	dispose() {
		this.detach();
	}

	/**
	 * Set the base observer position (and optionally heightOffset).
	 */
	setPosition(pos, heightOffset) {
		this._basePosition = toVector3(pos, this._basePosition);
		if (heightOffset !== undefined) {
			this._heightOffset = Number(heightOffset);
		}
		this._syncGeometry();
		return this;
	}

	setHeightOffset(zOffset) {
		this._heightOffset = Number(zOffset);
		this._syncGeometry();
		return this;
	}

	setYaw(yawDeg) {
		this._yaw = Number(yawDeg);
		this._syncGeometry();
		return this;
	}

	setPitch(pitchDeg) {
		this._pitch = MathUtils.clamp(Number(pitchDeg), -89, 89);
		this._syncGeometry();
		return this;
	}

	setOrientation(yawDeg, pitchDeg) {
		this._yaw = Number(yawDeg);
		this._pitch = MathUtils.clamp(Number(pitchDeg), -89, 89);
		this._syncGeometry();
		return this;
	}

	/**
	 * Aim the visibility cone directly at a 3D world target and sync yaw/pitch.
	 */
	lookAtTarget(target) {
		const t = toVector3(target);
		const pos = this._light.position;
		const dir = new Vector3().subVectors(t, pos);
		if (dir.lengthSq() > 1e-12) {
			dir.normalize();
			this._pitch = MathUtils.clamp(MathUtils.radToDeg(Math.asin(MathUtils.clamp(dir.z, -1, 1))), -89, 89);
			let yawDeg = MathUtils.radToDeg(Math.atan2(dir.y, dir.x));
			if (yawDeg < 0) yawDeg += 360;
			this._yaw = yawDeg;
		}
		this._light.lookAt(t);
		this._light.updateMatrixWorld();
		this._light._shadowDirty = true;
		this._helper.update();
		return this;
	}

	setConeAngle(coneDeg) {
		this._coneAngle = MathUtils.clamp(Number(coneDeg), 1, 170);
		this._syncGeometry();
		return this;
	}

	setRange(range) {
		this._range = Math.max(1, Number(range));
		this._syncGeometry();
		return this;
	}

	setShowVisible(enabled) {
		this._showVisible = Boolean(enabled);
		this.applyShading();
		return this;
	}

	setShowOccluded(enabled) {
		this._showOccluded = Boolean(enabled);
		this.applyShading();
		return this;
	}

	setVisibleColor(color) {
		this._visibleColor.set(color);
		this._light.color.copy(this._visibleColor);
		this.applyShading();
		return this;
	}

	setOccludedColor(color) {
		this._occludedColor.set(color);
		this.applyShading();
		return this;
	}

	setShowHelper(visible) {
		this._showHelper = Boolean(visible);
		this._helper.visible = this._showHelper;
		return this;
	}

	setSharpShadows(sharp) {
		this._sharpShadows = Boolean(sharp);
		this._light.sharpShadows = this._sharpShadows;
		this.applyShading();
		return this;
	}

	setFreezeShadowMap(freeze) {
		this._freezeShadowMap = Boolean(freeze);
		this._light.disableShadowUpdates = this._freezeShadowMap;
		if (!this._freezeShadowMap) {
			this._light._shadowDirty = true;
		}
		return this;
	}

	setBiasScale(scale) {
		this._biasScale = Math.max(0, Number(scale));
		this.applyShading();
		return this;
	}

	/**
	 * Force a one-frame shadow map re-capture even when `freezeShadowMap` is enabled.
	 */
	refreshShadowMap() {
		this._light._shadowDirty = true;
		return this;
	}

	setEnabled(enabled) {
		const next = Boolean(enabled);
		if (this._enabled === next) return this;
		this._enabled = next;

		if (this._enabled) {
			if (!this.children.includes(this._light)) this.add(this._light);
			if (!this.children.includes(this._helper)) this.add(this._helper);
			this._syncGeometry();
		} else {
			this.remove(this._light);
			this.remove(this._helper);
		}
		this.applyShading();
		return this;
	}

	/**
	 * Batch-update any subset of visibility parameters in one call.
	 */
	update(params = {}) {
		let geomDirty = false;
		let shadeDirty = false;

		if (params.position !== undefined) {
			this._basePosition = toVector3(params.position, this._basePosition);
			geomDirty = true;
		}
		if (params.heightOffset !== undefined) {
			this._heightOffset = Number(params.heightOffset);
			geomDirty = true;
		}
		if (params.yaw !== undefined) {
			this._yaw = Number(params.yaw);
			geomDirty = true;
		}
		if (params.pitch !== undefined) {
			this._pitch = MathUtils.clamp(Number(params.pitch), -89, 89);
			geomDirty = true;
		}
		if (params.coneAngle !== undefined) {
			this._coneAngle = MathUtils.clamp(Number(params.coneAngle), 1, 170);
			geomDirty = true;
		}
		if (params.range !== undefined) {
			this._range = Math.max(1, Number(params.range));
			geomDirty = true;
		}
		if (params.showVisible !== undefined || params.castLight !== undefined) {
			this._showVisible = Boolean(params.showVisible ?? params.castLight);
			shadeDirty = true;
		}
		if (params.showOccluded !== undefined || params.castShadow !== undefined) {
			this._showOccluded = Boolean(params.showOccluded ?? params.castShadow);
			shadeDirty = true;
		}
		if (params.visibleColor !== undefined || params.lightColor !== undefined) {
			this._visibleColor.set(params.visibleColor ?? params.lightColor);
			this._light.color.copy(this._visibleColor);
			shadeDirty = true;
		}
		if (params.occludedColor !== undefined || params.shadowColor !== undefined) {
			this._occludedColor.set(params.occludedColor ?? params.shadowColor);
			shadeDirty = true;
		}
		if (params.showHelper !== undefined) {
			this._showHelper = Boolean(params.showHelper);
			this._helper.visible = this._showHelper;
		}
		if (params.sharpShadows !== undefined) {
			this._sharpShadows = Boolean(params.sharpShadows);
			this._light.sharpShadows = this._sharpShadows;
			shadeDirty = true;
		}
		if (params.freezeShadowMap !== undefined) {
			this._freezeShadowMap = Boolean(params.freezeShadowMap);
			this._light.disableShadowUpdates = this._freezeShadowMap;
			if (!this._freezeShadowMap) this._light._shadowDirty = true;
		}
		if (params.biasScale !== undefined) {
			this._biasScale = Math.max(0, Number(params.biasScale));
			shadeDirty = true;
		}
		if (params.enabled !== undefined) {
			this.setEnabled(params.enabled);
		}

		if (geomDirty) this._syncGeometry();
		if (params.target !== undefined) this.lookAtTarget(params.target);
		if (shadeDirty) this.applyShading();

		return this;
	}

	/**
	 * Bind the sensor position to a Potree Measure so moving/dropping its marker
	 * updates the visibility origin live.
	 */
	bindToMeasure(measure, onUpdate) {
		this.unbindMeasure();
		if (!measure) return this;

		this._boundMeasure = measure;
		this._boundMeasureHandler = () => {
			if (measure.points && measure.points.length > 0) {
				const lastPt = measure.points[measure.points.length - 1].position;
				this.setPosition(lastPt);
				if (typeof onUpdate === 'function') onUpdate(lastPt, this);
			}
		};

		['marker_added', 'marker_moved', 'marker_dropped'].forEach(evt => {
			measure.addEventListener(evt, this._boundMeasureHandler);
		});
		this._boundMeasureHandler();
		return this;
	}

	unbindMeasure() {
		if (this._boundMeasure && this._boundMeasureHandler) {
			['marker_added', 'marker_moved', 'marker_dropped'].forEach(evt => {
				this._boundMeasure.removeEventListener(evt, this._boundMeasureHandler);
			});
		}
		this._boundMeasure = null;
		this._boundMeasureHandler = null;
		return this;
	}

	/**
	 * Start a single-point Measure in the attached viewer and live-bind this sensor to it.
	 */
	pickPositionFromViewer(options = {}) {
		if (!this._viewer || !this._viewer.measuringTool) return null;
		const measure = this._viewer.measuringTool.startInsertion({
			showDistances: false,
			showArea: false,
			closed: false,
			maxMarkers: 1,
			name: options.name || 'VisibilityOrigin',
		});
		this.bindToMeasure(measure, options.onUpdate);
		return measure;
	}

	/**
	 * Push current visibility mode & colors to all pointcloud materials in the attached viewer.
	 */
	applyShading() {
		if (!this._viewer) return this;

		const modeMask = this._enabled
			? ((this._showOccluded ? 1 : 0) | (this._showVisible ? 2 : 0))
			: 0;
		const visibleRgb = toRgb01(this._visibleColor);
		const occludedRgb = toRgb01(this._occludedColor);

		this._light.color.copy(this._visibleColor);

		for (const pc of this._viewer.scene.pointclouds) {
			if (!pc.material || !pc.material.uniforms) continue;
			const u = pc.material.uniforms;
			if (!u.uShadowMode) u.uShadowMode = { type: 'i', value: 1 };
			if (!u.uLightColor) u.uLightColor = { type: '3fv', value: [1, 1, 1] };
			if (!u.uShadowColor) u.uShadowColor = { type: '3fv', value: [0, 0, 0] };
			if (!u.uShadowSoftness) u.uShadowSoftness = { type: 'f', value: 1.5 };
			if (!u.uShadowBiasScale) u.uShadowBiasScale = { type: 'f', value: 2.0 };
			u.uShadowMode.value = modeMask;
			u.uLightColor.value = visibleRgb;
			u.uShadowColor.value = occludedRgb;
			u.uShadowSoftness.value = this._sharpShadows ? 0.0 : 1.5;
			u.uShadowBiasScale.value = this._biasScale;
		}
		return this;
	}

	/**
	 * Return a plain JSON-serializable snapshot of the sensor's current state.
	 */
	getState() {
		return {
			enabled: this._enabled,
			position: [this._basePosition.x, this._basePosition.y, this._basePosition.z],
			heightOffset: this._heightOffset,
			yaw: this._yaw,
			pitch: this._pitch,
			coneAngle: this._coneAngle,
			range: this._range,
			showVisible: this._showVisible,
			showOccluded: this._showOccluded,
			visibleColor: this.visibleColor,
			occludedColor: this.occludedColor,
			showHelper: this._showHelper,
			sharpShadows: this._sharpShadows,
			freezeShadowMap: this._freezeShadowMap,
			biasScale: this._biasScale,
		};
	}

	_syncGeometry() {
		this._light.position.set(
			this._basePosition.x,
			this._basePosition.y,
			this._basePosition.z + this._heightOffset
		);
		this._light.angle = MathUtils.degToRad(this._coneAngle);
		this._light.distance = this._range;

		const yawRad = MathUtils.degToRad(this._yaw);
		const pitchRad = MathUtils.degToRad(this._pitch);
		const dir = new Vector3(
			Math.cos(pitchRad) * Math.cos(yawRad),
			Math.cos(pitchRad) * Math.sin(yawRad),
			Math.sin(pitchRad)
		);
		const target = this._light.position.clone().addScaledVector(dir, Math.max(this._range * 0.25, 25));
		this._light.lookAt(target);
		this._light.updateMatrixWorld();
		this._light._shadowDirty = true;
		this._helper.update();
	}
}
