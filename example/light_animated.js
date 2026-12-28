import {Potree, PScene, Viewer, SpotLightHelper, AnimationPath, PointSizeType, PointShape} from '../dist/potree_module.js';
import * as THREE from 'three';

let initialized = false;
function init() {
	if (initialized) return;
	initialized = true;

	const stylesheets = `
		<link rel="stylesheet" type="text/css" href="/dist/potree/potree.css">
		<link rel="stylesheet" type="text/css" href="/libs/jquery-ui/jquery-ui.min.css">
		<link rel="stylesheet" type="text/css" href="/libs/openlayers3/ol.css">
		<link rel="stylesheet" type="text/css" href="/libs/spectrum/spectrum.css">
	`;
	document.head.insertAdjacentHTML('beforeend', stylesheets);

	const libs = `
	<script src="/libs/spectrum/spectrum.js"></script>
	<script src="/libs/jquery-ui/jquery-ui.min.js"></script>
	<script src="/libs/d3/d3.js"></script>
	<script src="/libs/proj4/proj4.js"></script>
	<script src="/libs/openlayers3/ol.js"></script>
	<script src="/libs/i18next/i18next.js"></script>
	<script src="/libs/plasio/js/laslaz.js"></script>
	`;
	document.body.insertAdjacentHTML('beforeend', libs);

	const potreeContainerHTML = `
	<div class="potree_container" style="position: absolute; width: 100%; height: 100%; left: 0px; top: 0px; ">
		<div id="potree_render_area" style="background-image: url('/resources/images/background.jpg');">
		</div>
		<div id="potree_sidebar_container"> </div>
		<div style="position: fixed; top: 12px; right: 15px; z-index: 10001; display: flex; gap: 8px;">
			<a href="/examples.html" style="background: rgba(17, 24, 39, 0.9); color: #38bdf8; padding: 6px 14px; border-radius: 6px; text-decoration: none; font-family: system-ui, -apple-system, sans-serif; font-size: 12px; font-weight: 600; border: 1px solid rgba(255, 255, 255, 0.2); backdrop-filter: blur(8px); box-shadow: 0 4px 12px rgba(0,0,0,0.5);">📚 All Examples</a>
			<a href="/index.html" style="background: rgba(17, 24, 39, 0.9); color: #38bdf8; padding: 6px 14px; border-radius: 6px; text-decoration: none; font-family: system-ui, -apple-system, sans-serif; font-size: 12px; font-weight: 600; border: 1px solid rgba(255, 255, 255, 0.2); backdrop-filter: blur(8px); box-shadow: 0 4px 12px rgba(0,0,0,0.5);">🏠 Main Viewer</a>
			<a href="/feature_test.html" style="background: rgba(17, 24, 39, 0.9); color: #38bdf8; padding: 6px 14px; border-radius: 6px; text-decoration: none; font-family: system-ui, -apple-system, sans-serif; font-size: 12px; font-weight: 600; border: 1px solid rgba(255, 255, 255, 0.2); backdrop-filter: blur(8px); box-shadow: 0 4px 12px rgba(0,0,0,0.5);">🧪 Feature Tests</a>
		</div>
	</div>`;

	document.body.innerHTML = potreeContainerHTML;

	window.Potree = new Potree();
	window.THREE = THREE;

	// Ensure classes and defines are attached to both Potree and window.Potree
	Potree.AnimationPath = AnimationPath;
	Potree.SpotLightHelper = SpotLightHelper;
	Potree.PointSizeType = PointSizeType || window.Potree.PointSizeType;
	Potree.PointShape = PointShape || window.Potree.PointShape;
	window.Potree.AnimationPath = AnimationPath;
	window.Potree.SpotLightHelper = SpotLightHelper;

	console.log("Loading Potree as Module - Light Animated Viewer");
	const potree_viewer = new Viewer(document.getElementById("potree_render_area"));
	window.viewer = potree_viewer;

	viewer.setEDLEnabled(true);
	viewer.setFOV(60);
	viewer.setPointBudget(2_000_000);
	viewer.setMinNodeSize(0);
	viewer.loadSettingsFromURL();
	viewer.setBackground("gradient");

	viewer.setDescription("Animated spotlight moving along a 3D spline trajectory.");

	let sceneSG = new PScene();
	viewer.setScene(sceneSG);

	// viewer.loadGUI(() => {
	// 	// viewer.setLanguage('en');

	// 	// Ensure sidebar is open and visible
	// 	// if (!viewer._sidebarOpen) {
	// 	// 	viewer.toggleSidebar();
	// 	// }

	// 	// Open relevant sections
	// 	const menuAppearance = document.querySelector('#menu_appearance');
	// 	if (menuAppearance && menuAppearance.nextElementSibling) {
	// 		menuAppearance.nextElementSibling.style.display = 'block';
	// 	}

	// 	const menuTools = document.querySelector('#menu_tools');
	// 	if (menuTools && menuTools.nextElementSibling) {
	// 		menuTools.nextElementSibling.style.display = 'block';
	// 	}

	// 	const menuScene = document.querySelector('#menu_scene');
	// 	if (menuScene && menuScene.nextElementSibling) {
	// 		menuScene.nextElementSibling.style.display = 'block';
	// 	}

	// 	// Add quick navigation links at the bottom of the sidebar
	// 	const sidebar = document.getElementById('potree_sidebar_container');
	// 	if (sidebar) {
	// 		const linkDiv = document.createElement('div');
	// 		linkDiv.style.margin = '15px 10px 25px 10px';
	// 		linkDiv.style.padding = '12px';
	// 		linkDiv.style.background = 'rgba(2, 132, 199, 0.12)';
	// 		linkDiv.style.border = '1px solid rgba(2, 132, 199, 0.5)';
	// 		linkDiv.style.borderRadius = '8px';
	// 		linkDiv.innerHTML = `
	// 			<div style="display: flex; flex-direction: column; gap: 8px;">
	// 				<a href="/examples.html" style="color: #38bdf8; text-decoration: none; font-weight: 600; font-size: 13px; display: flex; align-items: center; gap: 6px;">
	// 					<span>📚</span> All Examples Gallery
	// 				</a>
	// 				<a href="/index.html" style="color: #38bdf8; text-decoration: none; font-weight: 600; font-size: 13px; display: flex; align-items: center; gap: 6px;">
	// 					<span>🏠</span> Main Viewer
	// 				</a>
	// 				<a href="/feature_test.html" style="color: #38bdf8; text-decoration: none; font-weight: 600; font-size: 13px; display: flex; align-items: center; gap: 6px;">
	// 					<span>🧪</span> Feature Test Suite
	// 				</a>
	// 			</div>
	// 		`;
	// 		sidebar.appendChild(linkDiv);
	// 	}
	// });

	document.body.onresize = function () {
		const width = window.innerWidth;
		const height = window.innerHeight;

		viewer.renderer.setSize(width, height);
		viewer.scene.getActiveCamera().aspect = width / height;
		viewer.scene.getActiveCamera().updateProjectionMatrix();
	};

	// @ts-ignore
	document.body.onresize();

	// Load PointCloud
	let octreePath = "/pointclouds/vegetation_zone_ROW_75_20_1_64930dd1.las_converted/metadata.json";
	let octreeName = "Vegetation Zone";

	Potree.loadPointCloud(octreePath, octreeName, function (e) {
		sceneSG.addPointCloud(e.pointcloud);
		e.pointcloud.position.z = 0;
		let material = e.pointcloud.material;
		material.size = 1;
		material.pointSizeType = (Potree.PointSizeType || PointSizeType || window.Potree.PointSizeType).ADAPTIVE;
		material.activeAttributeName = "elevation";

		viewer.zoomTo(e.pointcloud);

		// 1. PointCloud center reference
		// let center = e.pointcloud.boundingBox.getCenter(new THREE.Vector3());
		let center = e.pointcloud.boundingBox.getCenter(new THREE.Vector3());

		// 2. Target position is the pointcloud center
		let targetPos = e.pointcloud.position.clone();;

		// Camera placed relative to pointcloud center
		viewer.scene.view.position.copy(new THREE.Vector3(41.557, -27.297, 26.594).add(center));
		viewer.scene.view.lookAt(center);

		// 3. Raw animation path points translated directly to the pointcloud position
		let rawPath = [
			[15.506560868146664, 19.85424459156799, 10.430903526784371],
			[24.153037203881826, 8.630984861344729, 7.868461364682684],
			[23.058229889155083, -9.364026455540067, 10.041731679632687],
			[15.391447906397026, -17.97155939811601, 13.277761105290196],
			[6.90802562298856, -17.486519615816228, 20.39621870363415],
			[14.015309300286365, -3.716868043023982, 23.822233937781892],
			[15.16757893483406, 14.923678231139498, 17.66449022142635],
		];

		// All path points translated directly to the pointcloud position
		let path = rawPath.map(v => new THREE.Vector3(...v).add(center));

		// 4. Spotlight positioned on the translated path and targeting the pointcloud center
		let light = new THREE.SpotLight(0xffffff, 3.0);
		light.distance = 100.0;
		light.angle = (45 / 180) * Math.PI;
		light.position.copy(targetPos.clone());

		// Spotlight target at the pointcloud center
		let target = light.target;
		target.position.copy(targetPos);
		viewer.scene.scene.add(target);
		light.lookAt(target.position);
		viewer.scene.scene.add(light);

		// Spotlight frustum helper (always visible on top of points)
		let sph = new SpotLightHelper(light, 0xffff00);
		sph.renderOrder = 9999;
		viewer.scene.scene.add(sph);

		// Target marker sphere at the pointcloud center (always visible on top)
		let targetMarker = new THREE.Mesh(
			new THREE.SphereGeometry(3.0, 32, 32),
			new THREE.MeshBasicMaterial({color: 0xff0044, depthTest: false})
		);
		targetMarker.renderOrder = 9999;
		targetMarker.position.copy(targetPos);
		viewer.scene.scene.add(targetMarker);

		// 5. Setup 3D Spline Animation Path
		let animationPath = new AnimationPath(path);
		animationPath.closed = true;

		{ // render the path line
			let geometry = animationPath.getGeometry();
			let lineMat = new THREE.LineBasicMaterial({color: 0x00ffff, linewidth: 3, depthTest: false});
			let line = new THREE.Line(geometry, lineMat);
			line.position.copy(targetPos.clone());
			line.renderOrder = 9999;
			viewer.scene.scene.add(line);
		}

		{ // render the control points of the path
			for (let pos of path) {
				let sg = new THREE.SphereGeometry(1.5, 16, 16);
				let sm = new THREE.MeshBasicMaterial({color: 0xff0000, depthTest: false});
				let s = new THREE.Mesh(sg, sm);
				s.renderOrder = 9999;
				s.position.copy(pos);
				viewer.scene.scene.add(s);
			}
		}

		// 6. Animate along path
		let speed = 20;
		let animation = animationPath.animate(0, Infinity, speed, t => {
			animation.repeat = true;

			// t is a value between 0 and 1
			let point = animation.getPoint(t);
			light.position.copy(point.add(target.position));
			light.lookAt(target.position);

			sph.update();
		});
		window.animation = animation;
	});
}

document.body.onload = init;
if (document.readyState === 'complete' || document.readyState === 'interactive') {
	init();
} else {
	window.addEventListener('DOMContentLoaded', init);
	window.addEventListener('load', init);
}

export {init};

