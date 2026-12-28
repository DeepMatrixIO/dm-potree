/**
 * Shared floating Example Info & Live Controls overlay (matching feature_test.html style).
 * Automatically attached to all catalogue examples via potree_bridge.js and index.js.
 */

const EXAMPLE_DESCRIPTIONS = {
	'index.html': 'Basic Potree ES-module viewer loading the default local Vegetation pointcloud with sidebar and standard controls.',
	'viewer.html': 'Standard Potree viewer demonstrating pointcloud loading, skybox background, adaptive point sizing, and sidebar tools.',
	'light_shadow.html': 'Interactive SpotLight shadow & light-casting example with independent Light/Shadow toggles, colors, Point Measure placement, Yaw/Pitch/Cone/Range controls, and built-in integration docs.',
	'light.html': 'Static SpotLight shadow-mapping test over a pointcloud.',
	'light_animated.html': 'ES-module animated SpotLight example.',
	'classifications.html': 'Runtime ASPRS classification scheme switching (Default, Tree-only, Random) on a classified pointcloud.',
	'clipping_volume.html': 'Interactive 3D box, polygon, and screen clipping volumes with Highlight / Inside / Outside tasks. Note: mixedFilters evaluate as AND conditions unless a STOP filter (addStaticStopFilter) is added after each volume, which makes them work as OR conditions.',
	'elevation_profile.html': 'Cross-section elevation profile tool with interactive 2D profile graph window.',
	'measurements.html': 'Linear distance, height, angle, area, and volume measurement tools.',
	'annotations.html': '3D spatial annotations with camera viewpoints and interactive labels.',
	'annotation_hierarchy.html': 'Nested hierarchical 3D annotations with parent/child visibility.',
	'animation_paths.html': 'Spline-based camera/object animation path with waypoints and playback.',
	'camera_animation.html': 'Keyframe camera animation along a 3D trajectory.',
	'360.html': '360-degree spherical panoramic image overlay aligned with a pointcloud.',
	'oriented_images.html': 'Camera-calibrated oriented photographs projected onto the 3D scene.',
	'geojson.html': 'Asynchronous non-blocking GeoJSONLoader over the Vegetation pointcloud with dynamic file selector, feature querying (layer.query), and live per-feature styling.',
	'geopackage.html': 'OGC GeoPackage vector layer loading and overlay on a pointcloud.',
	'shapefiles.html': 'ESRI Shapefile vector overlay reprojected onto a pointcloud.',
	'meshes.html': '3D PLY/OBJ mesh loading alongside a pointcloud.',
	'lines.html': '3D thick polylines (Line2) rendered in the Potree scene.',
	'multiple_pointclouds.html': 'Loading and rendering multiple pointclouds simultaneously in one scene.',
	'gradient_colors.html': 'Custom elevation color gradient palettes and repeat modes.',
	'matcap.html': 'MatCap shading mode using surface normals.',
	'custom_isolines.html': 'Custom elevation isolines (contour lines) shader visualization.',
	'custom_sidebar_section.html': 'Adding custom UI controls and sections to the Potree sidebar.',
	'toolbar.html': 'Custom floating toolbar integration for Potree tools.',
	'load_project.html': 'Saving and restoring a Potree project JSON state.',
	'copc.html': 'Cloud-Optimized Point Cloud (COPC .copc.laz) streaming loader.',
	'ept.html': 'Entwine Point Tile (EPT) dataset loader.',
	'ept_binary.html': 'Entwine Point Tile (EPT) binary encoding loader.',
	'ept_laz_14.html': 'Entwine Point Tile (EPT) LAZ 1.4 loader.',
	'ept_zstandard.html': 'Entwine Point Tile (EPT) Zstandard-compressed loader.',
	'lion_las.html': 'Direct LAS file loader (Lion Takanawa dataset).',
	'lion_laz.html': 'Direct LAZ compressed file loader (Lion Takanawa dataset).',
	'arena4d.html': 'Arena4D (.vpc) pointcloud format loader.',
	'cesium_ca13.html': 'Potree pointcloud synchronized with a Cesium 3D globe (CA13).',
	'cesium_ca13_v1_132.html': 'Potree + Cesium v1.132 synchronization test (CA13).',
	'cesium_retz.html': 'Potree pointcloud synchronized with Cesium globe (Retz).',
	'cesium_sorvilier.html': 'Potree pointcloud synchronized with Cesium globe (Sorvilier).',
	'features_ca13.html': 'Combined Potree feature showcase on the CA13 dataset.',
	'features_sorvilier.html': 'Combined Potree feature showcase on the Sorvilier dataset.',
	'extra_attributes.html': 'Visualizing custom extra point attributes (e.g. GPS time, custom scalars).',
	'extra_attributes_calkini.html': 'Custom extra attributes & segmentation visualization on the Calkini dataset.',
	'extra_attributes_fragua.html': 'Custom extra attributes visualization on the Fragua dataset.',
	'extra_attributes_inegi.html': 'Custom extra attributes visualization on the INEGI 40cm dataset.',
	'extra_attributes_kmeans.html': 'K-means clustered extra attributes visualization.',
	'extra_attributes_modified.html': 'Modified extra attributes color-range visualization.',
	'extra_attributes_module.html': 'ES-module extra attributes test.',
	'extra_attributes_veg.html': 'Vegetation extra attributes & distance visualization.',
	'extra_attributes_vegetation.html': 'Vegetation ROW pointcloud extra attributes test.',
};

function getPageFilename() {
	const parts = window.location.pathname.split('/').filter(Boolean);
	return decodeURIComponent(parts[parts.length - 1] || 'index.html');
}

function formatTitle(file) {
	if (file === 'index.html') return 'Basic Example';
	return file
		.replace(/\.html$/i, '')
		.replace(/[_-]+/g, ' ')
		.replace(/\b\w/g, c => c.toUpperCase());
}

function getStorageKey(file) {
	return `potree_example_status:${file}`;
}

function loadSavedStatus(file) {
	try {
		const raw = localStorage.getItem(getStorageKey(file));
		return raw ? JSON.parse(raw) : {passed: false, note: ''};
	} catch {
		return {passed: false, note: ''};
	}
}

function saveStatus(file, status) {
	try {
		localStorage.setItem(getStorageKey(file), JSON.stringify(status));
	} catch {
		// ignore storage quota errors
	}
}

export function initExampleUI(options = {}) {
	if (typeof document === 'undefined') return;
	if (document.getElementById('test-dashboard') || document.getElementById('example-control-panel')) return;

	const file = getPageFilename();
	const metaDesc = document.querySelector('meta[name="description"]')?.getAttribute('content')?.trim() || '';
	const customMeta = window.EXAMPLE_META || options || {};
	const title = customMeta.title || formatTitle(file);
	const description = customMeta.description || EXAMPLE_DESCRIPTIONS[file] || metaDesc || `Interactive Potree example (${file}).`;

	const saved = loadSavedStatus(file);

	const style = document.createElement('style');
	style.textContent = `
		#example-control-panel {
			position: fixed;
			top: 16px;
			right: 16px;
			width: 310px;
			max-height: calc(100vh - 32px);
			background: rgba(17, 24, 39, 0.92);
			backdrop-filter: blur(12px);
			-webkit-backdrop-filter: blur(12px);
			border: 1px solid rgba(255, 255, 255, 0.14);
			border-radius: 12px;
			color: #f3f4f6;
			z-index: 10005;
			display: flex;
			flex-direction: column;
			box-shadow: 0 12px 30px rgba(0, 0, 0, 0.55);
			font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
			font-size: 12px;
			overflow: hidden;
			transition: width 0.2s ease, height 0.2s ease;
		}
		#example-control-panel.minimized {
			width: 46px;
			height: 46px;
			border-radius: 23px;
		}
		#example-control-panel.minimized .ecp-body,
		#example-control-panel.minimized .ecp-title-text {
			display: none;
		}
		.ecp-header {
			padding: 11px 14px;
			background: rgba(31, 41, 55, 0.7);
			border-bottom: 1px solid rgba(255, 255, 255, 0.08);
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 8px;
			cursor: pointer;
			user-select: none;
		}
		.ecp-title {
			font-weight: 700;
			font-size: 13px;
			color: #38bdf8;
			display: flex;
			align-items: center;
			gap: 6px;
			min-width: 0;
		}
		.ecp-title-text {
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
		}
		.ecp-toggle {
			background: none;
			border: none;
			color: #9ca3af;
			cursor: pointer;
			font-size: 14px;
			padding: 2px 5px;
			border-radius: 4px;
		}
		.ecp-toggle:hover { background: rgba(255,255,255,0.1); color: #fff; }
		.ecp-body {
			padding: 12px 14px;
			overflow-y: auto;
			display: flex;
			flex-direction: column;
			gap: 10px;
		}
		.ecp-desc {
			font-size: 11px;
			line-height: 1.45;
			color: #cbd5e1;
			background: rgba(30, 41, 59, 0.55);
			border: 1px solid rgba(255, 255, 255, 0.06);
			border-radius: 8px;
			padding: 8px 10px;
		}
		.ecp-section {
			background: rgba(31, 41, 55, 0.4);
			border: 1px solid rgba(255, 255, 255, 0.06);
			border-radius: 8px;
			padding: 8px 10px;
			display: flex;
			flex-direction: column;
			gap: 7px;
		}
		.ecp-section-title {
			font-size: 10px;
			font-weight: 700;
			letter-spacing: 0.05em;
			text-transform: uppercase;
			color: #94a3b8;
		}
		.ecp-row {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 8px;
		}
		.ecp-row label {
			font-size: 11px;
			color: #cbd5e1;
			white-space: nowrap;
		}
		.ecp-row input[type="range"] {
			flex: 1;
			accent-color: #38bdf8;
			min-width: 0;
		}
		.ecp-row select, .ecp-row input[type="text"] {
			flex: 1;
			min-width: 0;
			background: #0f172a;
			color: #f8fafc;
			border: 1px solid rgba(255,255,255,0.14);
			border-radius: 5px;
			padding: 3px 6px;
			font-size: 11px;
		}
		.ecp-val {
			font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
			font-size: 10px;
			color: #38bdf8;
			min-width: 36px;
			text-align: right;
		}
		.ecp-btn-row {
			display: flex;
			flex-wrap: wrap;
			gap: 6px;
		}
		.ecp-btn {
			background: linear-gradient(135deg, #0284c7, #0369a1);
			color: #fff;
			border: none;
			border-radius: 6px;
			padding: 5px 9px;
			font-size: 11px;
			font-weight: 600;
			cursor: pointer;
			flex: 1;
			white-space: nowrap;
		}
		.ecp-btn:hover { background: linear-gradient(135deg, #0ea5e9, #0284c7); }
		.ecp-btn.secondary {
			background: rgba(51, 65, 85, 0.75);
			border: 1px solid rgba(255,255,255,0.12);
		}
		.ecp-btn.secondary:hover { background: rgba(71, 85, 105, 0.9); }
		.ecp-status {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 8px;
			padding-top: 4px;
			border-top: 1px solid rgba(255,255,255,0.08);
		}
		.ecp-check {
			display: inline-flex;
			align-items: center;
			gap: 6px;
			cursor: pointer;
			font-size: 11px;
			font-weight: 600;
			color: #cbd5e1;
		}
		.ecp-check input { accent-color: #10b981; cursor: pointer; }
		.ecp-badge {
			font-size: 10px;
			font-weight: 700;
			padding: 2px 7px;
			border-radius: 999px;
			text-transform: uppercase;
		}
		.ecp-badge.idle { background: rgba(107,114,128,0.2); color: #9ca3af; }
		.ecp-badge.passed { background: rgba(16,185,129,0.22); color: #10b981; }
	`;
	document.head.appendChild(style);

	const panel = document.createElement('div');
	panel.id = 'example-control-panel';
	panel.innerHTML = `
		<div class="ecp-header" id="ecp-header">
			<div class="ecp-title">
				<span>🧪</span>
				<span class="ecp-title-text" title="${title}">${title}</span>
			</div>
			<button class="ecp-toggle" id="ecp-min-btn" title="Minimize / Expand">—</button>
		</div>
		<div class="ecp-body">
			<div class="ecp-desc">${description}</div>

			<div class="ecp-section">
				<div class="ecp-section-title">Appearance &amp; Pointcloud</div>
				<div class="ecp-row">
					<label for="ecp-budget">Budget</label>
					<input type="range" id="ecp-budget" min="100000" max="5000000" step="100000" value="1000000">
					<span class="ecp-val" id="ecp-budget-val">1.0M</span>
				</div>
				<div class="ecp-row">
					<label for="ecp-size">Pt Size</label>
					<input type="range" id="ecp-size" min="0.1" max="5" step="0.1" value="1.0">
					<span class="ecp-val" id="ecp-size-val">1.0</span>
				</div>
				<div class="ecp-row">
					<label for="ecp-sizetype">Size Type</label>
					<select id="ecp-sizetype">
						<option value="0">Fixed</option>
						<option value="1">Attenuated</option>
						<option value="2" selected>Adaptive</option>
					</select>
				</div>
				<div class="ecp-row">
					<label for="ecp-attr">Attribute</label>
					<select id="ecp-attr">
						<option value="rgba">RGBA</option>
						<option value="elevation">Elevation</option>
						<option value="classification">Classification</option>
						<option value="intensity">Intensity</option>
						<option value="return number">Return Number</option>
						<option value="level of detail">Level of Detail</option>
						<option value="composite">Composite</option>
					</select>
				</div>
				<div class="ecp-row">
					<label for="ecp-bg">Background</label>
					<select id="ecp-bg">
						<option value="gradient">Gradient</option>
						<option value="skybox">Skybox</option>
						<option value="black">Black</option>
						<option value="white">White</option>
					</select>
				</div>
				<div class="ecp-row">
					<label class="ecp-check"><input type="checkbox" id="ecp-edl" checked> EDL Enabled</label>
					<label for="ecp-fov" style="margin-left:auto;">FOV</label>
					<input type="range" id="ecp-fov" min="25" max="100" step="5" value="60" style="max-width:75px;">
					<span class="ecp-val" id="ecp-fov-val">60°</span>
				</div>
			</div>

			<div class="ecp-section">
				<div class="ecp-section-title">Quick Actions</div>
				<div class="ecp-btn-row">
					<button class="ecp-btn" id="ecp-fit">🎯 Fit View</button>
					<button class="ecp-btn secondary" id="ecp-proj">📷 Proj</button>
					<button class="ecp-btn secondary" id="ecp-sidebar">☰ Sidebar</button>
				</div>
				<div class="ecp-btn-row">
					<button class="ecp-btn secondary" id="ecp-measure">📏 Measure</button>
					<button class="ecp-btn secondary" id="ecp-clear-meas">🗑️ Clear Meas</button>
				</div>
			</div>

			<div class="ecp-section">
				<div class="ecp-section-title">Verification</div>
				<div class="ecp-row">
					<input type="text" id="ecp-note" placeholder="Test notes..." value="${(saved.note || '').replace(/"/g, '&quot;')}">
				</div>
				<div class="ecp-status">
					<label class="ecp-check">
						<input type="checkbox" id="ecp-passed" ${saved.passed ? 'checked' : ''}>
						Checked Passed
					</label>
					<span class="ecp-badge ${saved.passed ? 'passed' : 'idle'}" id="ecp-badge">${saved.passed ? 'Passed' : 'Untested'}</span>
				</div>
			</div>
		</div>
	`;

	document.body.appendChild(panel);

	const header = panel.querySelector('#ecp-header');
	const minBtn = panel.querySelector('#ecp-min-btn');
	const toggleMin = () => {
		panel.classList.toggle('minimized');
		minBtn.textContent = panel.classList.contains('minimized') ? '+' : '—';
	};
	header.addEventListener('click', toggleMin);
	minBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleMin(); });

	const getViewer = () => window.viewer;
	const forEachPC = (fn) => {
		const v = getViewer();
		if (v && v.scene && Array.isArray(v.scene.pointclouds)) {
			v.scene.pointclouds.forEach(fn);
		}
	};

	const budgetInput = panel.querySelector('#ecp-budget');
	const budgetVal = panel.querySelector('#ecp-budget-val');
	budgetInput.addEventListener('input', () => {
		const val = parseInt(budgetInput.value, 10);
		budgetVal.textContent = `${(val / 1e6).toFixed(1)}M`;
		const v = getViewer();
		if (v && typeof v.setPointBudget === 'function') v.setPointBudget(val);
	});

	const sizeInput = panel.querySelector('#ecp-size');
	const sizeVal = panel.querySelector('#ecp-size-val');
	sizeInput.addEventListener('input', () => {
		const val = parseFloat(sizeInput.value);
		sizeVal.textContent = val.toFixed(1);
		forEachPC(pc => { if (pc.material) pc.material.size = val; });
	});

	const sizeTypeSel = panel.querySelector('#ecp-sizetype');
	sizeTypeSel.addEventListener('change', () => {
		const val = parseInt(sizeTypeSel.value, 10);
		forEachPC(pc => { if (pc.material) pc.material.pointSizeType = val; });
	});

	const attrSel = panel.querySelector('#ecp-attr');
	attrSel.addEventListener('change', () => {
		const val = attrSel.value;
		forEachPC(pc => { if (pc.material) pc.material.activeAttributeName = val; });
	});

	const bgSel = panel.querySelector('#ecp-bg');
	bgSel.addEventListener('change', () => {
		const v = getViewer();
		if (v && typeof v.setBackground === 'function') v.setBackground(bgSel.value);
	});

	const edlCheck = panel.querySelector('#ecp-edl');
	edlCheck.addEventListener('change', () => {
		const v = getViewer();
		if (v && typeof v.setEDLEnabled === 'function') v.setEDLEnabled(edlCheck.checked);
	});

	const fovInput = panel.querySelector('#ecp-fov');
	const fovVal = panel.querySelector('#ecp-fov-val');
	fovInput.addEventListener('input', () => {
		const val = parseInt(fovInput.value, 10);
		fovVal.textContent = `${val}°`;
		const v = getViewer();
		if (v && typeof v.setFOV === 'function') v.setFOV(val);
	});

	panel.querySelector('#ecp-fit').addEventListener('click', () => {
		const v = getViewer();
		if (!v) return;
		if (typeof v.fitToScreen === 'function') v.fitToScreen();
		else if (v.scene?.pointclouds?.length) v.zoomTo(v.scene.pointclouds[0]);
	});

	panel.querySelector('#ecp-proj').addEventListener('click', () => {
		const v = getViewer();
		if (v && v.scene && typeof v.setCameraMode === 'function') {
			v.setCameraMode(v.scene.cameraMode === 1 ? 0 : 1);
		}
	});

	panel.querySelector('#ecp-sidebar').addEventListener('click', () => {
		const v = getViewer();
		if (v && typeof v.toggleSidebar === 'function') v.toggleSidebar();
	});

	panel.querySelector('#ecp-measure').addEventListener('click', () => {
		const v = getViewer();
		if (v && v.measuringTool) {
			v.measuringTool.startInsertion({showDistances: true, showArea: false, closed: false, name: 'Distance'});
		}
	});

	panel.querySelector('#ecp-clear-meas').addEventListener('click', () => {
		const v = getViewer();
		if (v && v.scene && typeof v.scene.removeAllMeasurements === 'function') {
			v.scene.removeAllMeasurements();
		}
	});

	const passedCheck = panel.querySelector('#ecp-passed');
	const badge = panel.querySelector('#ecp-badge');
	const noteInput = panel.querySelector('#ecp-note');
	const persist = () => {
		const passed = passedCheck.checked;
		badge.className = `ecp-badge ${passed ? 'passed' : 'idle'}`;
		badge.textContent = passed ? 'Passed' : 'Untested';
		saveStatus(file, {passed, note: noteInput.value});
	};
	passedCheck.addEventListener('change', persist);
	noteInput.addEventListener('input', persist);

	// Sync initial UI state from viewer once it is created
	const syncTimer = setInterval(() => {
		const v = getViewer();
		if (!v) return;
		clearInterval(syncTimer);
		if (typeof v.getPointBudget === 'function') {
			const b = v.getPointBudget();
			budgetInput.value = String(b);
			budgetVal.textContent = `${(b / 1e6).toFixed(1)}M`;
		}
		if (typeof v.getEDLEnabled === 'function') {
			edlCheck.checked = Boolean(v.getEDLEnabled());
		}
		if (typeof v.getFOV === 'function') {
			const f = Math.round(v.getFOV());
			fovInput.value = String(f);
			fovVal.textContent = `${f}°`;
		}
		if (v.background && bgSel.querySelector(`option[value="${v.background}"]`)) {
			bgSel.value = v.background;
		}
	}, 250);
	setTimeout(() => clearInterval(syncTimer), 10000);
}

if (typeof document !== 'undefined') {
	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', () => initExampleUI(), {once: true});
	} else {
		initExampleUI();
	}
}
