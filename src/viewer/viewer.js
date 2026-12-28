import proj4 from 'proj4';
import {
	Clock,
	Matrix4,

	Object3D,
	OrthographicCamera,
	PerspectiveCamera,
	REVISION,
	Scene,
	Sphere,

	Vector2,
	Vector3,
	Vector4,
	WebGLRenderer
} from "three";
import {CameraMode, ClipMethod, ClipTask, ElevationGradientRepeat, LengthUnits} from "../defines.js";
import {FilterIntType, FilterOperationType} from "../utils/FilterConsts.js";
import {Features} from "../Features.js";
import {Renderer} from "../PotreeRenderer.js";
import {Utils} from "../utils.js";
import {makeDraggable, makeResizable} from "../utils/VanillaWindowControls.js";
import {ClippingTool} from "../utils/ClippingTool.js";
import {Message} from "../utils/Message.js";
import {TransformationTool} from "../utils/TransformationTool.js";
import {BoxVolume} from "../utils/Volume.js";
import {EDLRenderer} from "./EDLRenderer.js";
import {HQSplatRenderer} from "./HQSplatRenderer.js";
import {PotreeRenderer} from "./PotreeRenderer.js";
import {PScene} from "./Scene.js";


import {MapView} from "./map.js";//requires OL.
import {ProfileWindow, ProfileWindowController} from "./profile.js";
import {Sidebar} from "./sidebar.js";//not in use but it populates the sidebar functions

import {AnnotationTool} from "../utils/AnnotationTool.js";
import {MeasuringTool} from "../utils/MeasuringTool.js";
import {ProfileTool} from "../utils/ProfileTool.js";
import {VolumeTool} from "../utils/VolumeTool.js";
import {TetrahedralBoxTool, TetTool} from "../utils/TetrahedralBoxTool.js";

// import {VRButton} from '../../libs/js/extra/VRButton.js';

import {EventDispatcher} from "../EventDispatcher.js";
import {ClassificationScheme} from "../materials/ClassificationScheme.js";
import {DeviceOrientationControls} from "../navigation/DeviceOrientationControls.js";
import {EarthControls} from "../navigation/EarthControls.js";
import {FirstPersonControls} from "../navigation/FirstPersonControls.js";

import {InputHandler} from "../navigation/InputHandler.js";

import {OrbitControls} from "../navigation/OrbitControls.js";
//import {VRControls} from "../navigation/VRControls.js";

import {Compass} from "../utils/Compass.js";

import {NavigationCube} from "./NavigationCube.js";

import JSON5 from "../../libs/json5-2.1.3/json5.mjs";
import {updateFetchToken} from "../tokenUpdater.js";

import {ClusterTool} from "../dm_custom_tools/clustering/ClusterTool.js"; //JUST A REFERENCE
import {SelectionTool} from "../dm_custom_tools/clustering/SelectionTool.js"; //JUST A REFERENCE

// import * as TWEEN from '@tweenjs/tween.js';//0.15, now at eol
import * as TWEEN from '@tweenjs/tween.js';//0.15, now at eol
// import {interact} from 'interactjs'

// Minimal vanilla-JS replacement for jQuery's slideToggle(). Animates an
// element's height in/out depending on its current visibility, then
// invokes the optional callback once the transition completes.
function slideToggle(element, duration = 100, callback) {
	const isHidden = element.style.display === "none" || getComputedStyle(element).display === "none";

	element.style.overflow = "hidden";
	element.style.transition = `height ${duration}ms ease`;

	if (isHidden) {
		element.style.display = "";
		const targetHeight = element.scrollHeight + "px";
		element.style.height = "0px";

		requestAnimationFrame(() => {
			element.style.height = targetHeight;
		});

		setTimeout(() => {
			element.style.height = "";
			element.style.overflow = "";
			element.style.transition = "";
			if (callback) callback();
		}, duration);
	} else {
		element.style.height = element.scrollHeight + "px";

		requestAnimationFrame(() => {
			element.style.height = "0px";
		});

		setTimeout(() => {
			element.style.display = "none";
			element.style.height = "";
			element.style.overflow = "";
			element.style.transition = "";
			if (callback) callback();
		}, duration);
	}
}

export class Viewer extends EventDispatcher {

	ecef = '+proj=geocent +datum=WGS84 +units=m +no_defs +type=crs'; // ECEF
	wgs84 = '+proj=longlat +ellps=WGS84 +datum=WGS84 +no_defs +type=crs'; // WGS84
	webmerc = '+proj=merc +lon_0=0 +k=1 +x_0=0 +y_0=0 +a=6378137 +b=6378137 +units=m +no_defs +type=crs'; // WebMercator



	constructor(domElement, args = {}) {
		super();

		this.TWEENGROUP = new TWEEN.Group();
		////// additions
		proj4.defs("WGS84", "+proj=longlat +ellps=WGS84 +datum=WGS84 +no_defs");
		//wont break if not provided
		this.customUpdates = []; //ADDED by  @jguerrer // runs on each  loop before general update.i.e. viewer.scene.scene  or others. Check also Input Handler for other ways
		this.ecefRenderers = [];//ADDED by  @jguerrer // To render it before all other
		this.extraRenders = [];//ADDED by  @jguerrer // runs on each loop after potree  render loop
		this.currentWGS84Position = {lat: 0, lon: 0, alt: 0};//ADDED by  @jguerrer // updated on each loop before general update.
		this.currentECEFPosition = {x: 0, y: 0, z: 0};//ADDED by  @jguerrer // runs on each loop before general update.
		this.unitConversionFactor = 1.0;//

		//spatial information
		this._projection = null;//value of the current runtime prjection, if not defined, takes the first valid pointcloud projection definition
		this.isFeetBasedProjection = false;
		this._ecefPerspectiveCamera = new PerspectiveCamera(60, 1, 0.1, 1000);//ADDED by  @jguerrer // runs on each loop before general update.
		this._ecefOrthographicCamera = new OrthographicCamera(-500, 500, 500, -500, -1000000, 1000000);//ADDED by  @jguerrer // runs on each loop before general update.

		this._activeAttributeName = null;



		this.renderArea = domElement;
		this.guiLoaded = false;
		this.guiLoadTasks = [];
		this._sidebarOpen = false;
		this.sidebar = null;

		this.onVrListeners = [];

		this.messages = [];
		this.elMessages = document.createElement('div');
		this.elMessages.id = 'message_listing';
		this.elMessages.style.position = 'absolute';
		this.elMessages.style.zIndex = '1000';
		this.elMessages.style.left = '10px';
		this.elMessages.style.bottom = '10px';
		domElement.appendChild(this.elMessages);

		try {

			{ // generate missing dom hierarchy
				if (!domElement.querySelector('#potree_map')) {
					const potreeMap = document.createElement('div');
					potreeMap.id = 'potree_map';
					potreeMap.className = 'mapBox';
					potreeMap.style.position = 'absolute';
					potreeMap.style.left = '50px';
					potreeMap.style.top = '50px';
					potreeMap.style.width = '400px';
					potreeMap.style.height = '400px';
					potreeMap.style.display = 'none';

					const header = document.createElement('div');
					header.id = 'potree_map_header';
					header.style.position = 'absolute';
					header.style.width = '100%';
					header.style.height = '25px';
					header.style.top = '0px';
					header.style.backgroundColor = 'rgba(0,0,0,0.5)';
					header.style.zIndex = '1000';
					header.style.borderTopLeftRadius = '3px';
					header.style.borderTopRightRadius = '3px';

					const content = document.createElement('div');
					content.id = 'potree_map_content';
					content.className = 'map';
					content.style.position = 'absolute';
					content.style.zIndex = '100';
					content.style.top = '25px';
					content.style.width = '100%';
					content.style.height = 'calc(100% - 25px)';
					content.style.border = '2px solid rgba(0,0,0,0.5)';
					content.style.boxSizing = 'border-box';

					potreeMap.appendChild(header);
					potreeMap.appendChild(content);
					domElement.appendChild(potreeMap);
				}
				if (!domElement.querySelector('#potree_description')) {
					const potreeDescription = document.createElement('div');
					potreeDescription.id = 'potree_description';
					potreeDescription.className = 'potree_info_text';
					domElement.appendChild(potreeDescription);
				}

				if (!domElement.querySelector('#potree_annotations')) {
					let potreeAnnotationContainer = document.createElement('div');
					potreeAnnotationContainer.id = 'potree_annotation_container';
					potreeAnnotationContainer.style.position = 'absolute';
					potreeAnnotationContainer.style.zIndex = '100000';
					potreeAnnotationContainer.style.width = '100%';
					potreeAnnotationContainer.style.height = '100%';
					potreeAnnotationContainer.style.pointerEvents = 'none';
					domElement.appendChild(potreeAnnotationContainer);
				}

				if (!domElement.querySelector('#potree_quick_buttons')) {
					const potreeMap = document.createElement('div');
					potreeMap.id = 'potree_quick_buttons';
					potreeMap.className = 'quick_buttons_container';

					// {
					// 	let imgMenuToggle = document.createElement('img');
					// 	imgMenuToggle.src = new URL(Potree.resourcePath + '/icons/menu_button.svg').href;
					// 	imgMenuToggle.onclick = this.toggleSidebar;
					// 	// imgMenuToggle.classList.add('potree_menu_toggle');

					// 	potreeMap.append(imgMenuToggle);
					// }

					// {
					// 	let imgMenuToggle = document.createElement('img');
					// 	imgMenuToggle.src = new URL(Potree.resourcePath + '/icons/menu_button.svg').href;
					// 	imgMenuToggle.onclick = this.toggleSidebar;
					// 	// imgMenuToggle.classList.add('potree_menu_toggle');

					// 	potreeMap.append(imgMenuToggle);
					// }

					// {
					// 	let imgMenuToggle = document.createElement('img');
					// 	imgMenuToggle.src = new URL(Potree.resourcePath + '/icons/menu_button.svg').href;
					// 	imgMenuToggle.onclick = this.toggleSidebar;
					// 	// imgMenuToggle.classList.add('potree_menu_toggle');

					// 	potreeMap.append(imgMenuToggle);
					// }



					domElement.appendChild(potreeMap);
				}
			}

			this.pointCloudLoadedCallback = args.onPointCloudLoaded || function () {};

			// if( /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ) {
			//	defaultSettings.navigation = "Orbit";
			// }

			this.server = null;

			this.fov = 60;
			this.isFlipYZ = false;
			this.useDEMCollisions = false;
			this.generateDEM = false;
			this.minNodeSize = 30;
			this.edlStrength = 1.0;
			this.edlRadius = 1.4;
			this.edlOpacity = 1.0;
			this.useEDL = false;
			this.description = "";

			this.classifications = ClassificationScheme.DEFAULT;

			this.moveSpeed = 10;

			this.lengthUnit = LengthUnits.METER;
			this.lengthUnitDisplay = LengthUnits.METER;

			this.showBoundingBox = false;
			this.showAnnotations = true;
			this.freeze = false;
			this.clipTask = ClipTask.HIGHLIGHT;
			this.clipMethod = ClipMethod.INSIDE_ANY;

			this.elevationGradientRepeat = ElevationGradientRepeat.CLAMP;

			this.filterReturnNumberRange = [0, 7];
			this.filterNumberOfReturnsRange = [0, 7];
			this.filterGPSTimeRange = [-Infinity, Infinity];
			this.filterPointSourceIDRange = [0, 65535];

			this.potreeRenderer = null;
			this.edlRenderer = null;
			this.renderer = null;
			this.pRenderer = null;

			this.scene = null;
			this.sceneVR = null;
			this.overlay = null;
			this.overlayCamera = null;

			this.inputHandler = null;
			this.controls = null;

			this.clippingTool = null;
			this.transformationTool = null;
			this.navigationCube = null;
			this.compass = null;

			this.skybox = null;
			this.clock = new Clock();//deprecated ar threejs 183, but still works and is used in some places to get delta time
			this.background = null;

			this.initThree();

			if (args.noDragAndDrop) {

			} else {
				this.initDragAndDrop();
			}

			if (typeof Stats !== "undefined") {//??where does it comes from?
				this.stats = new Stats();
				this.stats.showPanel(0); // 0: fps, 1: ms, 2: mb, 3+: custom
				document.body.appendChild(this.stats.dom);
			}

			{
				let canvas = this.renderer.domElement;
				canvas.addEventListener("webglcontextlost", (e) => {
					try {
						console.log(e);
						// this.postMessage("WebGL context lost. \u2639");

						let gl = this.renderer.getContext();
						let error = gl.getError();
						console.log(error);
					} catch (error) {
						console.error("Error handling webglcontextlost:", error);
					}
				}, false);
			}

			{
				this.overlay = new Scene();
				this.overlayCamera = new OrthographicCamera(
					0, 1,
					1, 0,
					-1000, 1000
				);
			}

			this.pRenderer = new Renderer(this.renderer);

			{
				let near = 2.5;
				let far = 10.0;
				let fov = 90;

				this.shadowTestCam = new PerspectiveCamera(90, 1, near, far);
				this.shadowTestCam.position.set(3.50, -2.80, 8.561);
				this.shadowTestCam.lookAt(new Vector3(0, 0, 4.87));
			}


			let scene = new PScene(this.renderer);

			{ // create VR scene
				this.sceneVR = new Scene();

				// let texture = new TextureLoader().load(`${Potree.resourcePath}/images/vr_controller_help.jpg`);

				// let plane = new PlaneBufferGeometry(1, 1, 1, 1);
				// let infoMaterial = new MeshBasicMaterial({map: texture});
				// let infoNode = new Mesh(plane, infoMaterial);
				// infoNode.position.set(-0.5, 1, 0);
				// infoNode.scale.set(0.4, 0.3, 1);
				// infoNode.lookAt(0, 1, 0)
				// this.sceneVR.add(infoNode);

				// window.infoNode = infoNode;
			}

			this.setScene(scene);

			{
				this.inputHandler = new InputHandler(this);
				this.inputHandler.setScene(this.scene);


				//where are these being rendered and  updated?
				//within viewer.update are being update as result of camera changes
				//later rendered within potreeRenderer
				this.annotationTool = new AnnotationTool(this);//has its own render method and update method but no real implementation
				this.measuringTool = new MeasuringTool(this);//line, point, height, etc, they create measures
				this.profileTool = new ProfileTool(this);//Creates profile.js profiles
				this.volumeTool = new VolumeTool(this);//has its own update and render methods . Creates Box or SPhere volumes
				this.tetrahedralBoxTool = new TetrahedralBoxTool(this); // tool for creating and inserting TetrahedralBoxVolumes
				this.tetTool = this.tetrahedralBoxTool; // backwards compatibility alias
				this.clippingTool = new ClippingTool(this);//for polygon clips and polygonClipVolume
				this.transformationTool = new TransformationTool(this);//persistent handler attached per object to rotate and translate 3d object s
				this.navigationCube = new NavigationCube(this);//currently not attached nor used
				this.navigationCube.visible = false;

				this.compass = new Compass(this);

				this.createControls();

				this.clippingTool.setScene(this.scene);

				let onPointcloudAdded = (e) => {
					if (this.scene.pointclouds.length === 1) {
						let speed = e.pointcloud.boundingBox.getSize(new Vector3()).length();
						speed = speed / 5;
						this.setMoveSpeed(speed);
					}
				};

				let onVolumeRemoved = (e) => {
					this.inputHandler.deselect(e.volume);
				};

				this.addEventListener('scene_changed', (e) => {
					this.inputHandler.setScene(e.scene);
					this.clippingTool.setScene(this.scene);

					if (!e.scene.hasEventListener("pointcloud_added", onPointcloudAdded)) {
						e.scene.addEventListener("pointcloud_added", onPointcloudAdded);
					}

					if (!e.scene.hasEventListener("volume_removed", onPointcloudAdded)) {
						e.scene.addEventListener("volume_removed", onVolumeRemoved);
					}

				});

				this.scene.addEventListener("volume_removed", onVolumeRemoved);
				this.scene.addEventListener('pointcloud_added', onPointcloudAdded);
			}

			{ // set defaults
				this.setFOV(60);
				this.setEDLEnabled(false);
				this.setEDLRadius(1.4);
				this.setEDLStrength(0.4);
				this.setEDLOpacity(1.0);
				this.setClipTask(ClipTask.HIGHLIGHT);
				this.setClipMethod(ClipMethod.INSIDE_ANY);
				this.setPointBudget(1 * 1000 * 1000);
				this.setShowBoundingBox(false);
				this.setFreeze(false);
				this.setControls(this.orbitControls);
				this.setBackground('gradient');

				this.scaleFactor = 1;

				this.loadSettingsFromURL();
			}

			// start rendering!
			//if(args.useDefaultRenderLoop === undefined || args.useDefaultRenderLoop === true){
			//requestAnimationFrame(this.loop.bind(this));
			//}

			this.renderer.setAnimationLoop(this.loop.bind(this));

			//this.loadGUI = this.loadGUI.bind(this); //thi is meant to be called explicitly, to avoid heavy dependencies
			//the load GUI should be an external asset





			//ADDED by  @jguerrer
			this.extraTools = []
			//			this.selectionTool = new SelectionTool(this);
			this.clusterTool = new ClusterTool(this);
			this.selectionTool = new SelectionTool(this);//volume and polygon based


		} catch (e) {
			this.onCrash(e);
		}
	}


	//so we dont care about persoective or orthographic, as it depends on current projection and both have position
	get ecefCamera() {
		if (this.scene.getActiveCamera().isPerspectiveCamera) {
			return this._ecefPerspectiveCamera;
		} else {
			return this._ecefOrthographicCamera;
		}
	}

	set ecefCamera(value) {
		if (value.isPerspectiveCamera) {
			this._ecefPerspectiveCamera = value;
		} else {
			this._ecefOrthographicCamera = value;
		}
	}

	get projection() {
		return this._projection;
	}

	set projection(value) {

		if (value != null) {


			this._projection = value;

			this.isFeetBasedProjection =

				this._projection.includes('us-ft') ||
				this._projection.includes('ft') ||
				this._projection.includes('feet');

			if (this.isFeetBasedProjection) {
				this.setLengthUnit(LengthUnits.FEET.code);
				console.log("Setting feet as length and display unit based on projection definition");
			} else {
				this.setLengthUnit(LengthUnits.METER.code);
			}
			console.log('setting potree current projection')

			this.unitConversionFactor = this.isFeetBasedProjection ? 0.3048 : 1.0;
		}


	}



	//should be deprecated
	updateCurrentPosition() {
		try {



			//this.projection=this.getProjection()
			//proj4.defs("pointcloud",this.projection )
			if (this.projection !== null && this.projection !== '') {

				let pos = this.scene.getActiveCamera().position.clone();


				let ecefPosition =
					proj4("pointcloud", this.ecef, [pos.x, pos.y, pos.z]);
				let wgs84Position =
					proj4("pointcloud", this.wgs84, [pos.x, pos.y, pos.z]);
				this.currentECEFPosition = ecefPosition;
				this.currentWGS84Position = wgs84Position;


				return;
			}

			if (this.projection == '') {return;}

			if (this.projection == null) {
				this.projection = this.getProjection();
				if (this.projection) {
					proj4.defs("pointcloud", this.projection)
					proj4.defs(
						'EPSG:4978',
						'+proj=geocent +datum=WGS84 +units=m +no_defs +type=crs'
					);
				}
			}
			// 	let msg = "At least one point cloud is needed that specifies the ";
			// 				msg += "coordinate reference system before loading vector data.";
			// 				console.error(msg);

			// }

		} catch (e) {
			console.error(e);
		}

		//creating a new camera requires more code

	}






	updateCameraPosition(customCamera) {
		//const groundOffset = -40;
		const groundOffset = 0;
		this.unitConversionFactor = this.isFeetBasedProjection ? 0.3048 : 1.0;
		try {
			if (!this.scene || !this.scene.getActiveCamera()) {
				return;
			}

			//requestAnimationFrame(loop);//
			//let delta = window.viewer.clock?.getDelta()
			//window.viewer.update(delta, timestamp);
			//window.viewer.render();

			if (this.projection != null && this.projection != '') {
				//let camera = window.viewer.scene.getActiveCamera(); //custom or potree camera
				let camera = customCamera
					? customCamera
					: this.scene.getActiveCamera(); //custom or potree camera
				//let pPos = new Vector3(0, 0, 0).applyMatrix4(camera.matrixWorld);
				let cmw = camera.matrixWorld; //brings the transformation of the camera from 0 to world in utm as potree

				let t = new Matrix4().makeTranslation(0, 0, groundOffset); //translate to the given offset in z

				let n = new Matrix4();
				n.multiplyMatrices(t, cmw); //apply the translation to the camera matrix to get the new position offset

				let o = new Vector3(0, 0, 0).applyMatrix4(n); //origin

				let pRight = new Vector3(600, 0, 0).applyMatrix4(n);
				let pUp = new Vector3(0, 600, 0).applyMatrix4(n);
				let pTarget = this.scene.view.getPivot();
				pTarget.z = pTarget.z + groundOffset;
				//

				//projects to ECEF, requires a current UTM zone
				//@ts-ignore
				// if (this.UTMProjection === undefined) {
				//   this.updateUTMZone();
				// }


				//@ts-ignore
				let projectProj = this.projection; //
				let cPos = this.toECEF(o, projectProj); //offending line

				let cUpTarget = this.toECEF(pUp, projectProj);
				let cTarget = this.toECEF(pTarget, projectProj);
				let cDir = cTarget.clone().sub(cPos).normalize();
				let cUp = cUpTarget.clone().sub(cPos).normalize();

				if (cDir.x == 0 || cDir.y == 0 || cDir.z == 0) {
					cDir.x = 1;
					cDir.y = 1;
					cDir.z = 0;
				}

				///// only updating if it is different
				if (camera.type != this.ecefCamera.type) {//TODO check if is camera std method
					if (camera.isPerspectiveCamera) {
						this.ecefCamera = this._ecefPerspectiveCamera;
					} else if (camera.isOrthographicCamera) {
						this.ecefCamera = this._ecefOrthographicCamera;
					}
				}

				this.ecefCamera.position.set(cPos.x, cPos.y, cPos.z);
				this.ecefCamera.up.set(cUp.x, cUp.y, cUp.z);
				this.ecefCamera.lookAt(cTarget.x, cTarget.y, cTarget.z);

				let aspect = this.scene.getActiveCamera().aspect;
				//let aspect = window.viewer.scene.getActiveCamera().aspect;

				// if (aspect < 1) {
				//   let fovy = Math.PI * (camera.fov / 180);
				//   this.camera.fov = fovy
				// } else {
				//   let fovy = Math.PI * (camera.fov / 180);
				//   let fovx = Math.atan(Math.tan(0.5 * fovy) * aspect) * 2;
				//   this.camera.fov = fovx;
				//   //window.cesiumViewer.camera.frustum.fov = fovx;
				// }

				if (camera.isPerspectiveCamera) {
					// if (camera instanceof THREE.PerspectiveCamera) {
					this.ecefCamera.fov = camera.fov;

					// this.ecefCamera.aspect = aspect;
					this.ecefCamera.setFocalLength(camera.getFocalLength());
					this.ecefCamera.width = window.innerWidth;//to remove warnings
					this.ecefCamera.height = window.innerHeight;
					this.ecefCamera.near = camera.near;
					this.ecefCamera.far = camera.far;

					// } else if (camera instanceof THREE.OrthographicCamera) {
				} else if (camera.isOrthographicCamera) {
					let frustumHeight = camera.top - camera.bottom;
					let frustumWidth = camera.right - camera.left;
					this.ecefCamera.zoom = camera.zoom;
					this.ecefCamera.left = -frustumWidth / 2;
					this.ecefCamera.right = frustumWidth / 2;
					this.ecefCamera.top = frustumHeight / 2;
					this.ecefCamera.bottom = -frustumHeight / 2;
					this.ecefCamera.near = -50000;
					this.ecefCamera.far = 80000000;

				}

				this.ecefCamera.aspect = aspect;
				this.ecefCamera.updateProjectionMatrix();

				//rendering here only occurs if no errors

				return;
			}

			if (this.projection == '') {return;}

			if (this.projection == null) {
				this.projection = this.getProjection();
				if (this.projection) {
					proj4.defs("pointcloud", this.projection)
					proj4.defs(
						'EPSG:4978',
						'+proj=geocent +datum=WGS84 +units=m +no_defs +type=crs'
					);
				}
			}


			//rendering here occurs even if errors
		} catch (error) {
			//this is removed as produces excessive console logs
			//most errors ocurr if
			console.error('ERROR LOOP:', error);
		}
	}


	//creating a new camera requires more code




	// wgs84ToEcef(lat, lon, alt) {
	// 	// Convert latitude, longitude, altitude to ECEF
	// 	const [x, y, z] = proj4(this.wgs84, this.ecef, [lon, lat, alt]);
	// 	return {x, y, z};
	// }

	//takes the current projection and turns into ECEF. Requires WGS84 as intermediary
	//pos is Vector3
	toECEF(vector3, sourceProj) {
		// Define the source projection
		//const source = proj4.defs(sourceProj);

		//let pointCloudProjection = window.toScene;

		// Convert the coordinates from the source projection to WGS84
		//@ts-ignore
		//const [lon, lat, alt] = proj4(source, this.wgs84, [vector3.x, vector3.y, vector3.z]);

		// Convert the WGS84 coordinates to ECEF
		//const [x, y, z] = proj4(this.wgs84, this.ecef, [lon, lat, alt]);

		const [x, y, z] = proj4(sourceProj, this.ecef, [vector3.x, vector3.y, vector3.z * this.unitConversionFactor]);


		//return { x, y, z };
		return new Vector3(x, y, z);
	}


	getWGS84Position() {
		return this.currentWGS84Position;
	}

	getECEFPosition() {
		return this.currentECEFPosition;
	}

	getCurrentPosition() {
		return {wgs84: this.currentWGS84Position, ecef: this.currentECEFPosition};
	}

	//for clustering tool
	addPointCluster(pointCluster) {
		this.pointClusters.push(pointCluster);
	}
	//on adding custom tools
	removePointCluster(pointCluster) {
		const index = this.pointClusters.indexOf(pointCluster);
		if (index > -1) {
			this.pointClusters.splice(index, 1);
		}
	}
	getTool(name) {
		return this.extraTools.find((tool) => tool.name === name);
	}

	addTool(tool) {
		this.extraTools.push(tool);
		tool.init(this);//commit the viewer

	}

	removeTool(name) {
		this.extraTools = this.extraTools.filter((tool) => tool.name !== name);

	}

	//ADDED by  @jguerrer
	triggerUpdates() {
		try {
			this.customUpdates.forEach((item) => {
				if (item.visible) {
					item.refresh(this);
				}
			});
		} catch (e) {
			console.error(e);
		}
	}

	ecefRenderer() {
		if (this.ecefRenderer.length) {
			this.ecefRenderers.forEach((render) => {
				render();

			})
		}
	};

	preRender(timestamp) {
		try {
			if (this.preRenderers.length) {
				this.preRenderers.forEach((item) => {
					if (item.visible) {
						item.render(this);
					}
				});
			}
		} catch (e) {
			console.error(e);
		}
	}

	postRender(timestamp) {
		try {
			if (this.postRenderers.length) {
				this.postRenderers.forEach((item) => {
					if (item.visible) {
						item.render(this);
					}
				});
			}
		} catch (e) {
			console.error(e);
		}
	}


	//ADDED by  @jguerrer
	extraRenderers(timestamp) {
		try {
			if (this.extraRenders != null) {//added by jguerrer to enable Cesium extra render, requires an extra attr
				this.extraRenders.forEach((newRender) => {newRender(timestamp)}
				);
			}
		} catch (e) {
			console.error(e, 'Error on extra renderer');
		}
	}


	onCrash(error) {
		this.renderArea.innerHTML = '';

		if (!this.renderArea.querySelector('#potree_failpage')) {
			const elFailPage = document.createElement('div');
			elFailPage.id = 'potree_failpage';
			elFailPage.className = 'potree_failpage';
			elFailPage.innerHTML = `
				<h1>Potree Encountered An Error </h1>

				<p>
				This may happen if your browser or graphics card is not supported.
				<br>
				We recommend to use
				<a href="https://www.google.com/chrome/browser" target="_blank" style="color:initial">Chrome</a>
				or
				<a href="https://www.mozilla.org/" target="_blank">Firefox</a>.
				</p>

				<p>
				Please also visit <a href="http://webglreport.com/" target="_blank">webglreport.com</a> and
				check whether your system supports WebGL.
				</p>
				<p>
				If you are already using one of the recommended browsers and WebGL is enabled,
				consider filing an issue report at <a href="https://github.com/potree/potree/issues" target="_blank">github</a>,<br>
				including your operating system, graphics card, browser and browser version, as well as the
				error message below.<br>
				Please do not report errors on unsupported browsers.
				</p>

				<pre id="potree_error_console" style="width: 100%; height: 100%"></pre>
			`;

			const elErrorMessage = elFailPage.querySelector('#potree_error_console');
			elErrorMessage.innerHTML = error.stack;

			this.renderArea.appendChild(elFailPage);
		}

		throw error;
	}

	// ------------------------------------------------------------------------------------
	// Viewer API
	// ------------------------------------------------------------------------------------

	setScene(scene) {
		if (scene === this.scene) {
			return;
		}

		let oldScene = this.scene;
		this.scene = scene;

		this.dispatchEvent({
			type: 'scene_changed',
			oldScene: oldScene,
			scene: scene
		});

		{ // Annotations
			document.querySelectorAll('.annotation').forEach(el => el.remove());
			// for(let annotation of this.scene.annotations){
			//	this.renderArea.appendChild(annotation.domElement[0]);
			// }

			this.scene.annotations.traverse(annotation => {
				this.renderArea.appendChild(annotation.domElement);
			});

			if (!this.onAnnotationAdded) {
				this.onAnnotationAdded = e => {
					// console.log("annotation added: " + e.annotation.title);

					e.annotation.traverse(node => {

						document.getElementById('potree_annotation_container').appendChild(node.domElement);						//this.renderArea.appendChild(node.domElement[0]);
						node.scene = this.scene;
					});
				};
			}

			if (oldScene) {
				oldScene.annotations.removeEventListener('annotation_added', this.onAnnotationAdded);
			}
			this.scene.annotations.addEventListener('annotation_added', this.onAnnotationAdded);
		}
	};

	setControls(controls) {
		if (controls !== this.controls) {
			if (this.controls) {
				this.controls.enabled = false;
				this.inputHandler.removeInputListener(this.controls);
			}

			this.controls = controls;
			this.controls.enabled = true;
			this.inputHandler.addInputListener(this.controls);
		}
	}

	getControls() {

		if (this.renderer.xr.isPresenting) {
			return this.vrControls;
		} else {
			return this.controls;
		}

	}

	enableControls() {

		this.controls.stop();

		this.controls.enabled = true;

	}

	disableControls() {

		this.controls.enabled = false;
		this.controls.stop();

	}


	getMinNodeSize() {
		return this.minNodeSize;
	};

	setMinNodeSize(value) {
		if (this.minNodeSize !== value) {
			this.minNodeSize = value;
			this.dispatchEvent({'type': 'minnodesize_changed', 'viewer': this});
		}
	};

	getBackground() {
		return this.background;
	}

	setBackground(bg) {
		if (this.background === bg) {
			return;
		}

		// TODO, provide better path

		if (bg === "skybox") {
			// this.skybox = Utils.loadSkybox(new URL(Potree.resourcePath + '/textures/skybox2/').href);
			this.skybox = Utils.loadSkybox('/textures/skybox2/');

		}

		this.background = bg;
		this.dispatchEvent({'type': 'background_changed', 'viewer': this});
	}

	setDescription(value) {
		this.description = value;

		const el = document.getElementById('potree_description');
		if (el) {
			el.innerHTML = value;
		}
	}

	getDescription() {
		return this.description;
	}

	setShowBoundingBox(value) {
		if (this.showBoundingBox !== value) {
			this.showBoundingBox = value;
			this.dispatchEvent({'type': 'show_boundingbox_changed', 'viewer': this});
		}
	};

	getShowBoundingBox() {
		return this.showBoundingBox;
	};

	setMoveSpeed(value) {
		if (this.moveSpeed !== value) {
			this.moveSpeed = value;
			this.dispatchEvent({'type': 'move_speed_changed', 'viewer': this, 'speed': value});
		}
	};

	getMoveSpeed() {
		return this.moveSpeed;
	};

	setWeightClassification(w) {
		for (let i = 0;i < this.scene.pointclouds.length;i++) {
			this.scene.pointclouds[i].material.weightClassification = w;
			this.dispatchEvent({'type': 'attribute_weights_changed' + i, 'viewer': this});
		}
	};

	setFreeze(value) {
		value = Boolean(value);
		if (this.freeze !== value) {
			this.freeze = value;
			this.dispatchEvent({'type': 'freeze_changed', 'viewer': this});
		}
	};

	getFreeze() {
		return this.freeze;
	};

	getClipTask() {
		return this.clipTask;
	}

	getClipMethod() {
		return this.clipMethod;
	}

	setClipTask(value) {
		if (this.clipTask !== value) {

			this.clipTask = value;

			this.dispatchEvent({
				type: "cliptask_changed",
				viewer: this
			});
		}
	}

	setClipMethod(value) {
		if (this.clipMethod !== value) {

			this.clipMethod = value;

			this.dispatchEvent({
				type: "clipmethod_changed",
				viewer: this
			});
		}
	}

	setElevationGradientRepeat(value) {
		if (this.elevationGradientRepeat !== value) {

			this.elevationGradientRepeat = value;

			this.dispatchEvent({
				type: "elevation_gradient_repeat_changed",
				viewer: this
			});
		}
	}


	get activeAttributeName() {
		return this._activeAttributeName;
	}

	set activeAttributeName(value) {
		this._activeAttributeName = value;
		if (this.scene && this.scene.pointclouds) {
			this.scene.pointclouds.forEach(pc => {
				pc.material.activeAttributeName = value;
			});
		}
	}

	setPointBudget(value) {
		if (Potree.pointBudget !== value) {
			Potree.pointBudget = parseInt(value);
			this.dispatchEvent({'type': 'point_budget_changed', 'viewer': this});
		}
	};

	getPointBudget() {
		return Potree.pointBudget;
	};

	setShowAnnotations(value) {
		if (this.showAnnotations !== value) {
			this.showAnnotations = value;
			this.dispatchEvent({'type': 'show_annotations_changed', 'viewer': this});
		}
	}

	getShowAnnotations() {
		return this.showAnnotations;
	}

	setDEMCollisionsEnabled(value) {
		if (this.useDEMCollisions !== value) {
			this.useDEMCollisions = value;
			this.dispatchEvent({'type': 'use_demcollisions_changed', 'viewer': this});
		};
	};

	getDEMCollisionsEnabled() {
		return this.useDEMCollisions;
	};

	setEDLEnabled(value) {
		value = Boolean(value) && Features.SHADER_EDL.isSupported();

		if (this.useEDL !== value) {
			this.useEDL = value;
			this.dispatchEvent({'type': 'use_edl_changed', 'viewer': this});
		}
	};

	getEDLEnabled() {
		return this.useEDL;
	};

	setEDLRadius(value) {
		if (this.edlRadius !== value) {
			this.edlRadius = value;
			this.dispatchEvent({'type': 'edl_radius_changed', 'viewer': this});
		}
	};

	getEDLRadius() {
		return this.edlRadius;
	};

	setEDLStrength(value) {
		if (this.edlStrength !== value) {
			this.edlStrength = value;
			this.dispatchEvent({'type': 'edl_strength_changed', 'viewer': this});
		}
	};

	getEDLStrength() {
		return this.edlStrength;
	};

	setEDLOpacity(value) {
		if (this.edlOpacity !== value) {
			this.edlOpacity = value;
			this.dispatchEvent({'type': 'edl_opacity_changed', 'viewer': this});
		}
	};

	getEDLOpacity() {
		return this.edlOpacity;
	};

	setFOV(value) {
		if (this.fov !== value) {
			this.fov = value;
			this.dispatchEvent({'type': 'fov_changed', 'viewer': this});
		}
	};

	getFOV() {
		return this.fov;
	};

	disableAnnotations() {
		try {
			this.scene.annotations.traverse(annotation => {
				// annotation.domElement.css('pointer-events', 'none');
				annotation.domElement.style.pointerEvents = 'none';

				// return annotation.visible;
			});
		} catch (e) {
			console.error('Error disabling annotations', e);
		}
	};

	enableAnnotations() {
		try {
			this.scene.annotations.traverse(annotation => {
				annotation.domElement.style.pointerEvents = 'auto';
			});
		} catch (e) {
			console.error('Error enabling annotations', e);
		}
	}

	setClassifications(classifications) {
		this.classifications = classifications;

		this.dispatchEvent({'type': 'classifications_changed', 'viewer': this});
	}

	setClassificationVisibility(key, value) {
		if (!this.classifications[key]) {
			this.classifications[key] = {visible: value, name: 'no name'};
			this.dispatchEvent({'type': 'classification_visibility_changed', 'viewer': this});
		} else if (this.classifications[key].visible !== value) {
			this.classifications[key].visible = value;
			this.dispatchEvent({'type': 'classification_visibility_changed', 'viewer': this});
		}
	}

	toggleAllClassificationsVisibility() {

		let numVisible = 0;
		let numItems = 0;
		for (const key of Object.keys(this.classifications)) {
			if (this.classifications[key].visible) {
				numVisible++;
			}
			numItems++;
		}

		let visible = true;
		if (numVisible === numItems) {
			visible = false;
		}

		let somethingChanged = false;

		for (const key of Object.keys(this.classifications)) {
			if (this.classifications[key].visible !== visible) {
				this.classifications[key].visible = visible;
				somethingChanged = true;
			}
		}

		if (somethingChanged) {
			this.dispatchEvent({'type': 'classification_visibility_changed', 'viewer': this});
		}
	}

	setFilterReturnNumberRange(from, to) {
		this.filterReturnNumberRange = [from, to];
		this.dispatchEvent({'type': 'filter_return_number_range_changed', 'viewer': this});
	}

	setFilterNumberOfReturnsRange(from, to) {
		this.filterNumberOfReturnsRange = [from, to];
		this.dispatchEvent({'type': 'filter_number_of_returns_range_changed', 'viewer': this});
	}

	setFilterGPSTimeRange(from, to) {
		this.filterGPSTimeRange = [from, to];
		this.dispatchEvent({'type': 'filter_gps_time_range_changed', 'viewer': this});
	}

	setFilterPointSourceIDRange(from, to) {
		this.filterPointSourceIDRange = [from, to]
		this.dispatchEvent({'type': 'filter_point_source_id_range_changed', 'viewer': this});
	}

	setLengthUnit(value) {
		switch (value) {
			case 'm':
				this.lengthUnit = LengthUnits.METER;
				this.lengthUnitDisplay = LengthUnits.METER;
				break;
			case 'ft':
				this.lengthUnit = LengthUnits.FEET;
				this.lengthUnitDisplay = LengthUnits.FEET;
				break;
			case 'in':
				this.lengthUnit = LengthUnits.INCH;
				this.lengthUnitDisplay = LengthUnits.INCH;
				break;
		}

		this.dispatchEvent({'type': 'length_unit_changed', 'viewer': this, value: value});
	};

	// setLengthUnitAndDisplayUnit(lengthUnitValue, lengthUnitDisplayValue) {
	// 	switch (lengthUnitValue) {
	// 		case 'm':
	// 			this.lengthUnit = LengthUnits.METER;
	// 			break;
	// 		case 'ft':
	// 			this.lengthUnit = LengthUnits.FEET;
	// 			break;
	// 		case 'in':
	// 			this.lengthUnit = LengthUnits.INCH;
	// 			break;
	// 	}

	// 	switch (lengthUnitDisplayValue) {
	// 		case 'm':
	// 			this.lengthUnitDisplay = LengthUnits.METER;
	// 			break;
	// 		case 'ft':
	// 			this.lengthUnitDisplay = LengthUnits.FEET;
	// 			break;
	// 		case 'in':
	// 			this.lengthUnitDisplay = LengthUnits.INCH;
	// 			break;
	// 	}

	// 	this.dispatchEvent({'type': 'length_unit_changed', 'viewer': this, value: lengthUnitValue});
	// };

	setLengthDisplayUnit(value) {
		switch (value) {
			case 'm':
				this.lengthUnitDisplay = LengthUnits.METER;
				break;
			case 'ft':
				this.lengthUnitDisplay = LengthUnits.FEET;
				break;
			case 'in':
				this.lengthUnitDisplay = LengthUnits.INCH;
				break;
		}

		this.dispatchEvent({'type': 'length_unit_display_changed', 'viewer': this, value: value});
	}


	setLengthUnitAndDisplayUnit(lengthUnitValue, lengthUnitDisplayValue) {
		switch (lengthUnitValue) {
			case 'm':
				this.lengthUnit = LengthUnits.METER;
				break;
			case 'ft':
				this.lengthUnit = LengthUnits.FEET;
				break;
			case 'in':
				this.lengthUnit = LengthUnits.INCH;
				break;
		}

		this.setLengthDisplayUnit(lengthUnitDisplayValue);

		this.dispatchEvent({'type': 'length_unit_changed', 'viewer': this, value: lengthUnitValue});
	};


	zoomTo(node, factor, animationDuration = 0) {
		let view = this.scene.view;

		let camera = this.scene.cameraP.clone();
		camera.rotation.copy(this.scene.cameraP.rotation);
		camera.rotation.order = "ZXY";
		camera.rotation.x = Math.PI / 2 + view.pitch;
		camera.rotation.z = view.yaw;
		camera.updateMatrix();
		camera.updateMatrixWorld();
		camera.zoomTo(node, factor);

		let bs;
		if (node.boundingSphere) {
			bs = node.boundingSphere;
		} else if (node.geometry && node.geometry.boundingSphere) {
			bs = node.geometry.boundingSphere;
		} else {
			bs = node.boundingBox.getBoundingSphere(new Sphere());
		}
		bs = bs.clone().applyMatrix4(node.matrixWorld);

		let startPosition = view.position.clone();
		let endPosition = camera.position.clone();
		let startTarget = view.getPivot();
		let endTarget = bs.center;
		let startRadius = view.radius;
		let endRadius = endPosition.distanceTo(endTarget);

		let easing = TWEEN.Easing.Quartic.Out;

		{ // animate camera position
			let pos = startPosition.clone();
			let tween = new TWEEN.Tween(pos).to(endPosition, animationDuration);
			tween.easing(easing);

			tween.onUpdate(() => {
				view.position.copy(pos);
			});
			tween.onComplete(() => {
				this.TWEENGROUP.remove(tween);
			});

			this.TWEENGROUP.add(tween);//so animation is held at viewer.update
			tween.start();
			// const animate = (time = 0) => {
			// 	requestAnimationFrame(animate);
			// 	tween.update(time);

			// };
			// animate();
		}

		{ // animate camera target
			let target = startTarget.clone();
			let tween = new TWEEN.Tween(target,).to(endTarget, animationDuration);
			tween.easing(easing);
			tween.onUpdate(() => {
				view.lookAt(target);
			});
			tween.onComplete(() => {
				view.lookAt(target);
				this.dispatchEvent({type: 'focusing_finished', target: this});
				this.TWEENGROUP.remove(tween);
			});

			this.dispatchEvent({type: 'focusing_started', target: this});
			this.TWEENGROUP.add(tween);//so animation is held at viewer.update
			tween.start();
			// const animate = (time = 0) => {
			// 	requestAnimationFrame(animate);
			// 	tween.update(time);

			// };
			// animate();
		}

		//newer tween requires animation




	};

	moveToGpsTimeVicinity(time) {
		const result = Potree.Utils.findClosestGpsTime(time, viewer);

		const box = result.node.pointcloud.deepestNodeAt(result.position).getBoundingBox();
		const diameter = box.min.distanceTo(box.max);

		const camera = this.scene.getActiveCamera();
		const offset = camera.getWorldDirection(new Vector3()).multiplyScalar(diameter);
		const newCamPos = result.position.clone().sub(offset);

		this.scene.view.position.copy(newCamPos);
		this.scene.view.lookAt(result.position);
	}

	showAbout() {
		document.addEventListener('DOMContentLoaded', function () {
			// Replace jQuery UI dialog with a standard alternative
			// Example: Using native <dialog> if supported, or a library
			const aboutPanel = document.getElementById('about-panel');
			if (aboutPanel && typeof aboutPanel.showModal === 'function') {
				// If it's a <dialog> element, show it
				aboutPanel.showModal();
			} else {
				// Fallback: Implement custom dialog logic or use a library
				console.log('Dialog functionality needs implementation');
				// e.g., aboutPanel.style.display = 'block'; // Basic show
			}
		});
	};

	getBoundingBox(pointclouds) {
		return this.scene.getBoundingBox(pointclouds);
	};

	getGpsTimeExtent() {
		const range = [Infinity, -Infinity];

		for (const pointcloud of this.scene.pointclouds) {
			const attributes = pointcloud.pcoGeometry.pointAttributes.attributes;
			const aGpsTime = attributes.find(a => a.name === "gps-time");

			if (aGpsTime) {
				range[0] = Math.min(range[0], aGpsTime.range[0]);
				range[1] = Math.max(range[1], aGpsTime.range[1]);
			}
		}

		return range;
	}

	fitToScreen(factor = 1, animationDuration = 0) {
		let box = this.getBoundingBox(this.scene.pointclouds);

		let node = new Object3D();
		node.boundingBox = box;

		this.zoomTo(node, factor, animationDuration);
		this.controls.stop();
	};

	toggleNavigationCube() {
		this.navigationCube.visible = !this.navigationCube.visible;
	}

	//set current view from any of the 6 axis views
	setView(view) {
		if (!view) return;

		switch (view) {
			case "F":
				this.setFrontView();
				break;
			case "B":
				this.setBackView();
				break;
			case "L":
				this.setLeftView();
				break;
			case "R":
				this.setRightView();
				break;
			case "U":
				this.setTopView();
				break;
			case "D":
				this.setBottomView();
				break;
		}
	}

	setTopView() {
		this.scene.view.yaw = 0;
		this.scene.view.pitch = -Math.PI / 2;

		this.fitToScreen();
	};

	setBottomView() {
		this.scene.view.yaw = -Math.PI;
		this.scene.view.pitch = Math.PI / 2;

		this.fitToScreen();
	};

	setFrontView() {
		this.scene.view.yaw = 0;
		this.scene.view.pitch = 0;

		this.fitToScreen();
	};

	setBackView() {
		this.scene.view.yaw = Math.PI;
		this.scene.view.pitch = 0;

		this.fitToScreen();
	};

	setLeftView() {
		this.scene.view.yaw = -Math.PI / 2;
		this.scene.view.pitch = 0;

		this.fitToScreen();
	};

	setRightView() {
		this.scene.view.yaw = Math.PI / 2;
		this.scene.view.pitch = 0;

		this.fitToScreen();
	};

	// for non world apps
	flipYZ() {
		this.isFlipYZ = !this.isFlipYZ;

		// TODO flipyz
		console.log('TODO');
	}

	setCameraMode(mode) {
		this.scene.cameraMode = mode;

		for (let pointcloud of this.scene.pointclouds) {
			pointcloud.material.useOrthographicCamera = mode == CameraMode.ORTHOGRAPHIC;
		}
	}


	//enforcing an proj4 projection definition for the first valid def
	getProjection() {
		let proj = this.projection
		if (!proj || proj === null) {
			proj = this.getFirstValidProjection();
		}
		return proj;
	}

	/**
	 * Set the viewer default projection based on the first pointcloud, otherwise null.
	 * Another option is to scroll and assign the first valid projection.
	 *
	 */

	getFirstValidProjection() {
		// const pointcloud = this.scene.pointclouds[0];//sometimes fails if pointclouds is empty
		let pc = this.scene.pointclouds.find((pc) => pc.projection && pc.projection != '');
		if (pc && pc.projection) {
			console.log(pc.projection);
			return pc.projection;
		}
		return null;

	}


	//if not null, returns it, otherwise null
	getFirstProjection() {
		const pointcloud = this.scene.pointclouds[0];//sometimes fails if pointclouds is empty
		if (pointcloud) {
			return pointcloud.projection;
		} else {
			return null;
		}
	}

	//returns a list of all projections in the scene
	getProjectionsList() {

		let projectionsList = this.scene.pointclouds.map((pointcloud) => {
			return [pointcloud.name] = pointcloud.projection;
		})

		console.log(projectionsList)
		return projectionsList
	}

	//retrieve the project options  from an url
	async loadProject(url) {

		const fetchOptions = updateFetchToken({headers: {}});//added by jguerrer


		const response = await fetch(url, fetchOptions);//added by jguerrer

		const text = await response.text();
		const json = JSON5.parse(text);
		// const json = JSON.parse(text);

		if (json.type === "Potree") {
			Potree.loadProject(viewer, json);
		}

		//Potree.loadProject(this, url);
	}

	saveProject() {
		return Potree.saveProject(this);
	}

	/**
	 * Load potree project from url
	 */
	loadSettingsFromURL() {
		if (Utils.getParameterByName("pointSize")) {
			this.setPointSize(parseFloat(Utils.getParameterByName("pointSize")));
		}

		if (Utils.getParameterByName("FOV")) {
			this.setFOV(parseFloat(Utils.getParameterByName("FOV")));
		}

		if (Utils.getParameterByName("opacity")) {
			this.setOpacity(parseFloat(Utils.getParameterByName("opacity")));
		}

		if (Utils.getParameterByName("edlEnabled")) {
			let enabled = Utils.getParameterByName("edlEnabled") === "true";
			this.setEDLEnabled(enabled);
		}

		if (Utils.getParameterByName('edlRadius')) {
			this.setEDLRadius(parseFloat(Utils.getParameterByName('edlRadius')));
		}

		if (Utils.getParameterByName('edlStrength')) {
			this.setEDLStrength(parseFloat(Utils.getParameterByName('edlStrength')));
		}

		if (Utils.getParameterByName('pointBudget')) {
			this.setPointBudget(parseFloat(Utils.getParameterByName('pointBudget')));
		}

		if (Utils.getParameterByName('showBoundingBox')) {
			let enabled = Utils.getParameterByName('showBoundingBox') === 'true';
			if (enabled) {
				this.setShowBoundingBox(true);
			} else {
				this.setShowBoundingBox(false);
			}
		}

		if (Utils.getParameterByName('material')) {
			let material = Utils.getParameterByName('material');
			this.setMaterial(material);
		}

		if (Utils.getParameterByName('pointSizing')) {
			let sizing = Utils.getParameterByName('pointSizing');
			this.setPointSizing(sizing);
		}

		if (Utils.getParameterByName('quality')) {
			let quality = Utils.getParameterByName('quality');
			this.setQuality(quality);
		}

		if (Utils.getParameterByName('position')) {
			let value = Utils.getParameterByName('position');
			value = value.replace('[', '').replace(']', '');
			let tokens = value.split(';');
			let x = parseFloat(tokens[0]);
			let y = parseFloat(tokens[1]);
			let z = parseFloat(tokens[2]);

			this.scene.view.position.set(x, y, z);
		}

		if (Utils.getParameterByName('target')) {
			let value = Utils.getParameterByName('target');
			value = value.replace('[', '').replace(']', '');
			let tokens = value.split(';');
			let x = parseFloat(tokens[0]);
			let y = parseFloat(tokens[1]);
			let z = parseFloat(tokens[2]);

			this.scene.view.lookAt(new Vector3(x, y, z));
		}

		if (Utils.getParameterByName('background')) {
			let value = Utils.getParameterByName('background');
			this.setBackground(value);
		}

		// if(Utils.getParameterByName("elevationRange")){
		//	let value = Utils.getParameterByName("elevationRange");
		//	value = value.replace("[", "").replace("]", "");
		//	let tokens = value.split(";");
		//	let x = parseFloat(tokens[0]);
		//	let y = parseFloat(tokens[1]);
		//
		//	this.setElevationRange(x, y);
		//	//this.scene.view.target.set(x, y, z);
		// }
	};

	// ------------------------------------------------------------------------------------
	// Viewer Internals
	// ------------------------------------------------------------------------------------

	createControls() {
		{ // create FIRST PERSON CONTROLS
			this.fpControls = new FirstPersonControls(this);
			this.fpControls.enabled = false;
			this.fpControls.addEventListener('start', this.disableAnnotations.bind(this));
			this.fpControls.addEventListener('end', this.enableAnnotations.bind(this));
		}

		// { // create GEO CONTROLS
		//	this.geoControls = new GeoControls(this.scene.camera, this.renderer.domElement);
		//	this.geoControls.enabled = false;
		//	this.geoControls.addEventListener("start", this.disableAnnotations.bind(this));
		//	this.geoControls.addEventListener("end", this.enableAnnotations.bind(this));
		//	this.geoControls.addEventListener("move_speed_changed", (event) => {
		//		this.setMoveSpeed(this.geoControls.moveSpeed);
		//	});
		// }

		{ // create ORBIT CONTROLS
			this.orbitControls = new OrbitControls(this);
			this.orbitControls.enabled = false;
			this.orbitControls.addEventListener('start', this.disableAnnotations.bind(this));
			this.orbitControls.addEventListener('end', this.enableAnnotations.bind(this));
		}

		{ // create EARTH CONTROLS
			this.earthControls = new EarthControls(this);
			this.earthControls.enabled = false;
			this.earthControls.addEventListener('start', this.disableAnnotations.bind(this));
			this.earthControls.addEventListener('end', this.enableAnnotations.bind(this));
		}

		{ // create DEVICE ORIENTATION CONTROLS
			this.deviceControls = new DeviceOrientationControls(this);
			this.deviceControls.enabled = false;
			this.deviceControls.addEventListener('start', this.disableAnnotations.bind(this));
			this.deviceControls.addEventListener('end', this.enableAnnotations.bind(this));
		}

		if (false)//refactoring to three 169 and gltf crashes
		{ // create VR CONTROLS
			this.vrControls = new VRControls(this);
			this.vrControls.enabled = false;
			this.vrControls.addEventListener('start', this.disableAnnotations.bind(this));
			this.vrControls.addEventListener('end', this.enableAnnotations.bind(this));
		}


	};

	//explicit action to modofy the render area for sidebar.  Should be removed or placed outside.

	toggleSidebar() {
		try {
			const sidebarArea = this.renderArea.querySelector('#potree_sidebar_container')
				|| this.renderArea.parentElement?.querySelector('#potree_sidebar_container')
				|| document.getElementById('potree_sidebar_container');
			if (!sidebarArea) return;
			this._sidebarOpen = !this._sidebarOpen;

			if (this._sidebarOpen) {
				sidebarArea.style.display = '';
				this.renderArea.style.left = '300px';
			} else {
				sidebarArea.style.display = 'none';
				this.renderArea.style.left = '0px';
			}
			if (this.renderer && this.renderer.domElement) {
				this.renderer.domElement.style.left = '0px';
			}
		} catch (e) {
			console.error("Error toggling sidebar viewer.toggleSidebar", e);
		}
	};

	toggleMap() {
		// let map = $('#potree_map');
		// map.toggle(100);

		if (this.mapView) {
			this.mapView.toggle();
		}
	};

	onGUILoaded(callback) {
		if (this.guiLoaded) {
			callback();
		} else {
			this.guiLoadTasks.push(callback);
		}
	}

	promiseGuiLoaded() {
		return new Promise(resolve => {

			if (this.guiLoaded) {
				resolve();
			} else {
				this.guiLoadTasks.push(resolve);
			}

		});
	}


	//add all graphical elements, which may be ommited on std module and required explicit loading

	// it initializes a Sidebar from sidebar.html which subsecuently loads profile.html  and map.

	//is we disable map, no more ol is needed here
	//

	//it looks for potree_sidebar_container and potree_quick_buttons in the dom, so they need to be present in the html file
	//profile is openly added and is not restricted to be present


	loadGUI(callback) {

		if (callback) {
			this.onGUILoaded(callback);
		}

		let viewer = this;
		let sidebarContainer = this.renderArea.querySelector('#potree_sidebar_container')
			|| this.renderArea.parentElement?.querySelector('#potree_sidebar_container')
			|| document.getElementById('potree_sidebar_container');
		if (!sidebarContainer) {
			sidebarContainer = document.createElement('div');
			sidebarContainer.id = 'potree_sidebar_container';
			this.renderArea.appendChild(sidebarContainer);
		}

		// Resolve sidebar.html from /src/viewer/ in Vite dev, or /potree/ in built dist/
		const sidebarCandidates = (Potree.scriptPath && Potree.scriptPath.endsWith('/src'))
			? ['/src/viewer/sidebar.html', '/potree/sidebar.html', './potree/sidebar.html']
			: ['/potree/sidebar.html', './potree/sidebar.html', '/src/viewer/sidebar.html'];

		const fetchFirstOk = async (urls) => {
			for (const url of urls) {
				try {
					const resp = await fetch(url);
					if (resp.ok) return await resp.text();
				} catch (_) {}
			}
			throw new Error(`Could not load sidebar.html from ${urls.join(', ')}`);
		};

		const iconBase = (Potree.resourcePath || '/resources').replace(/\/$/, '');

		fetchFirstOk(sidebarCandidates)
			.then(html => {
				sidebarContainer.innerHTML = html;
				this._sidebarOpen = false;
				sidebarContainer.style.display = 'none';
				this.renderArea.style.left = '0px';
				if (this.renderer && this.renderer.domElement) {
					this.renderer.domElement.style.left = '0px';
				}
				//toggle button
				let imgMenuToggle = document.createElement('img');
				imgMenuToggle.src = `${iconBase}/icons/menu_button.svg`;
				imgMenuToggle.onclick = () => this.toggleSidebar();
				imgMenuToggle.classList.add('potree_menu_toggle');

				//map toggle
				let imgMapToggle = document.createElement('img');
				imgMapToggle.src = `${iconBase}/icons/map_icon.png`;

				imgMapToggle.style.display = 'none';
				imgMapToggle.onclick = e => {this.toggleMap();};
				imgMapToggle.id = 'potree_map_toggle';

				//quickButtons
				let elButtons = this.renderArea.querySelector('#potree_quick_buttons');
				if (!elButtons) {
					elButtons = document.createElement('div');
					elButtons.id = 'potree_quick_buttons';
					elButtons.className = 'quick_buttons_container';
					this.renderArea.appendChild(elButtons);
				}
				elButtons.appendChild(imgMenuToggle);
				elButtons.appendChild(imgMapToggle);

				this.sidebar = new Sidebar(this);//not really workking as needs a sidebar_Root
				this.sidebar.init();

				//appends the required html elements
				// fetch(new URL(Potree.scriptPath + '/profile.html').href)//requires to fix scriptPath, which may be used extensively
				////  ////

				this.loadProfileGUI();

				// fetch(new URL('/potree/profile.html').href)
				// 	.then(response => response.text())
				// 	.then(html => {
				// 		//1
				// 		const template = document.createElement('template');
				// 		template.innerHTML = html;
				// 		document.body.appendChild(template.content);//this

				// 		//2
				// 		this.profileWindow = new ProfileWindow(this);

				// 		//3
				// 		this.profileWindowController = new ProfileWindowController(this);

				// 		//accessing the html components, but should be unaware of the implementation
				// 		//4
				// 		const elProfileWindow = document.getElementById('profile_window');
				// 		const elProfileTitlebar = document.getElementById('profile_titlebar');


				// 		if (elProfileWindow && elProfileTitlebar) {
				// 			makeDraggable(elProfileWindow, {
				// 				handle: elProfileTitlebar,
				// 				containment: document.body,
				// 			});
				// 			makeResizable(elProfileWindow, {
				// 				containment: document.body,
				// 				handles: ['n', 'e', 's', 'w'],
				// 			});
				// 		}

				// 		this.guiLoaded = true;
				// 		for (let task of this.guiLoadTasks) {
				// 			task();
				// 		}
				// 	})
				// 	.catch(err => {
				// 		console.error('Failed to load profile window:', err);
				// 		this.guiLoaded = true;
				// 		for (let task of this.guiLoadTasks) {
				// 			task();
				// 		}
				// 	});

				////////////////////////////////////////////////////// PROFILE WINDOW REMOVED FOR TESTING PURPOSES
				// Load profile.html using fetch
				// fetch(new URL(Potree.scriptPath + '/profile.html').href)

				// fetch(new URL('/potree/profile.html').href)
				// let profilePath = `./potree/profile.html`;
				// fetch(profilePath)
				// 	.then(response => response.text())
				// 	.then(profileHtml => {
				// 		let elProfile = document.createElement('div');
				// 		elProfile.innerHTML = profileHtml;
				// 		// Append children to body
				// 		while (elProfile.firstChild) {
				// 			document.body.appendChild(elProfile.firstChild);
				// 		}

				// 		// Replace jQuery UI draggable/resizable with a library or custom implementation
				// 		// Example: Using interact.js (install via npm)

				// 		//removed for testing unless find another way
				// 		import('interactjs').then(interact => {
				// 			interact('#profile_window')
				// 				.draggable({
				// 					// Configure drag options
				// 				})
				// 				.resizable({
				// 					// Configure resize options
				// 				});
				// 		});




				// 		// Document ready equivalent
				// 		document.addEventListener('DOMContentLoaded', () => {
				// 			this.guiLoaded = true;
				// 			for (let task of this.guiLoadTasks) {
				// 				task();
				// 			}
				// 		});
				// 	});
			});

		return this.promiseGuiLoaded();
	}






	// setProfileWindow(profileWindow) {
	// 	this._profileWindow = profileWindow;
	// }


	get profileWindowController() {
		return this._profileWindowController;//do not run on null profile window object
	}

	set profileWindowController(profileWindowController) {
		this._profileWindowController = profileWindowController;
	}

	//dont run on null profile window object
	get profileWindow() {

		if (!this._profileWindow) {
			this.loadProfileGUI();
		}
		return this._profileWindow;

	}

	set profileWindow(profileWindow) {
		this._profileWindow = profileWindow;
	}

	loadProfileGUI(profileUrl) {
		const defaultUrl = (Potree.scriptPath && Potree.scriptPath.endsWith('/src'))
			? '/src/viewer/profile.html'
			: '/potree/profile.html';
		const targetUrl = profileUrl || defaultUrl;
		return fetch(new URL(targetUrl, window.location.origin).href)
			.then(response => {
				if (!response.ok) {
					throw new Error(`Failed to fetch ${targetUrl}: ${response.status} ${response.statusText}`);
				}
				return response.text();
			})
			.then(html => {
				//1
				const template = document.createElement('template');
				template.innerHTML = html;
				document.body.appendChild(template.content);//this

				//2
				this.profileWindow = new ProfileWindow(this);

				//3
				this.profileWindowController = new ProfileWindowController(this);

				//accessing the html components, but should be unaware of the implementation
				//4
				const elProfileWindow = document.getElementById('profile_window');
				const elProfileTitlebar = document.getElementById('profile_titlebar');


				if (elProfileWindow && elProfileTitlebar) {
					makeDraggable(elProfileWindow, {
						handle: elProfileTitlebar,
						containment: document.body,
					});
					makeResizable(elProfileWindow, {
						containment: document.body,
						handles: ['n', 'e', 's', 'w'],
					});
				}

				this.guiLoaded = true;
				for (let task of this.guiLoadTasks) {
					task();
				}
			})
			.catch(err => {
				console.error('Failed to load profile window:', err);
				this.guiLoaded = true;
				for (let task of this.guiLoadTasks) {
					task();
				}
			});
	}

	setLanguage(lang) {
		// Translations are handled by the host UI; kept as a no-op for compatibility.
	}

	setServer(server) {
		this.server = server;
	}

	initDragAndDrop() {
		function allowDrag(e) {
			e.dataTransfer.dropEffect = 'copy';
			e.preventDefault();
		}

		let dropHandler = async (event) => {
			console.log(event);
			event.preventDefault();

			for (const item of event.dataTransfer.items) {
				console.log(item);

				if (item.kind !== "file") {
					continue;
				}

				const file = item.getAsFile();

				const isJson5 = file.name.toLowerCase().endsWith(".json5");
				const isGeoPackage = file.name.toLowerCase().endsWith(".gpkg");

				if (isJson5) {
					try {

						const text = await file.text();
						const json = JSON5.parse(text);

						if (json.type === "Potree") {
							Potree.loadProject(viewer, json);
						}
					} catch (e) {
						console.error("failed to parse the dropped file as JSON");
						console.error(e);
					}
				} else if (isGeoPackage) {
					const hasPointcloud = viewer.scene.pointclouds.length > 0;

					if (!hasPointcloud) {
						let msg = "At least one point cloud is needed that specifies the ";
						msg += "coordinate reference system before loading vector data.";
						console.error(msg);
					} else {

						proj4.defs("WGS84", "+proj=longlat +ellps=WGS84 +datum=WGS84 +no_defs");
						proj4.defs("pointcloud", this.getFirstValidProjection());
						let transform = proj4("WGS84", "pointcloud");

						const buffer = await file.arrayBuffer();

						const params = {
							transform: transform,
							source: file.name,
						};

						const geo = await Potree.GeoPackageLoader.loadBuffer(buffer, params);
						viewer.scene.addGeopackage(geo);
					}
				}

			}
		};


		document.body.addEventListener("dragenter", allowDrag);
		document.body.addEventListener("dragover", allowDrag);
		document.body.addEventListener("drop", dropHandler);
	}

	initThree() {

		console.log(`initializing js ${REVISION}`);

		let width = this.renderArea.clientWidth;
		let height = this.renderArea.clientHeight;

		let contextAttributes = {
			alpha: true,
			depth: true,
			stencil: false,
			antialias: false,
			//premultipliedAlpha: _premultipliedAlpha,
			preserveDrawingBuffer: true,
			powerPreference: "high-performance",
		};

		// let contextAttributes = {
		// 	alpha: false,
		// 	preserveDrawingBuffer: true,
		// };

		// let contextAttributes = {
		// 	alpha: false,
		// 	preserveDrawingBuffer: true,
		// };

		//		let canvas = document.createElement("canvas");
		let canvas = document.getElementById('potree');
		//added to query if canvas is already created and  avoid left over canvases
		if (canvas === null) {
			canvas = document.createElement('canvas');
			canvas.setAttribute('id', 'potree');
		}
		//let context = canvas.getContext('webgl', contextAttributes );//up to 124 webgl 1 was supported
		let context = canvas.getContext('webgl2', contextAttributes);//to be tested as glsl functions changed

		this.renderer = new WebGLRenderer({
			alpha: true,
			premultipliedAlpha: false,
			canvas: canvas,
			context: context,
			antialias: true, //reduce jagged edges on shapes
		});
		this.renderer.sortObjects = false;
		this.renderer.setSize(width, height);
		this.renderer.autoClear = false;
		this.renderArea.appendChild(this.renderer.domElement);
		this.renderer.domElement.tabIndex = '2222';
		this.renderer.domElement.style.position = 'absolute';
		this.renderer.domElement.addEventListener('mousedown', () => {
			this.renderer.domElement.focus();
		});
		//this.renderer.domElement.focus();

		// NOTE: If extension errors occur, pass the string into this.renderer.extensions.get(x) before enabling
		// enable frag_depth extension for the interpolation shader, if available
		let gl = this.renderer.getContext();
		//gl.getExtension('EXT_frag_depth');
		gl.getExtension('WEBGL_depth_texture');
		gl.getExtension('WEBGL_color_buffer_float'); 	// Enable explicitly for more portability, EXT_color_buffer_float is the proper name in WebGL 2

		if (gl.createVertexArray == null) {
			let extVAO = gl.getExtension('OES_vertex_array_object');

			if (!extVAO) {
				throw new Error("OES_vertex_array_object extension not supported");
			}

			gl.createVertexArray = extVAO.createVertexArrayOES.bind(extVAO);
			gl.bindVertexArray = extVAO.bindVertexArrayOES.bind(extVAO);
		}

	}

	updateAnnotations() {

		if (!this.visibleAnnotations) {
			this.visibleAnnotations = new Set();
		}

		this.scene.annotations.updateBounds();
		this.scene.cameraP.updateMatrixWorld();
		this.scene.cameraO.updateMatrixWorld();

		let distances = [];

		let renderAreaSize = this.renderer.getSize(new Vector2());

		let viewer = this;

		let visibleNow = [];
		this.scene.annotations.traverse(annotation => {

			if (annotation === this.scene.annotations) {
				return true;
			}

			if (!annotation.visible) {
				return false;
			}

			annotation.scene = this.scene;

			let element = annotation.domElement;

			let position = annotation.position.clone();
			position.add(annotation.offset);
			if (!position) {
				position = annotation.boundingBox.getCenter(new Vector3());
			}

			let distance = viewer.scene.cameraP.position.distanceTo(position);
			let radius = annotation.boundingBox.getBoundingSphere(new Sphere()).radius;

			let screenPos = new Vector3();
			let screenSize = 0;

			{
				// SCREEN POS
				screenPos.copy(position).project(this.scene.getActiveCamera());
				screenPos.x = renderAreaSize.x * (screenPos.x + 1) / 2;
				screenPos.y = renderAreaSize.y * (1 - (screenPos.y + 1) / 2);


				// SCREEN SIZE
				if (viewer.scene.cameraMode == CameraMode.PERSPECTIVE) {
					let fov = Math.PI * viewer.scene.cameraP.fov / 180;
					let slope = Math.tan(fov / 2.0);
					let projFactor = 0.5 * renderAreaSize.y / (slope * distance);
					screenSize = radius * projFactor;
				} else {
					screenSize = Utils.projectedRadiusOrtho(radius, viewer.scene.cameraO.projectionMatrix, renderAreaSize.x, renderAreaSize.y);
				}
			}

			// element.css("left", screenPos.x + "px");
			element.style.left = screenPos.x + "px";
			// element.css("left", screenPos.y + "px");
			element.style.top = screenPos.y + "px";
			//element.css("display", "block");

			let zIndex = 10000000 - distance * (10000000 / this.scene.cameraP.far);
			if (annotation.descriptionVisible) {
				zIndex += 10000000;
			}
			// element.css("z-index", Math.floor(zIndex));
			element.style.zIndex = Math.floor(zIndex);

			if (annotation.children.length > 0) {
				let expand = screenSize > annotation.collapseThreshold || annotation.boundingBox.containsPoint(this.scene.getActiveCamera().position);
				annotation.expand = expand;

				if (!expand) {
					//annotation.display = (screenPos.z >= -1 && screenPos.z <= 1);
					let inFrustum = (screenPos.z >= -1 && screenPos.z <= 1);
					if (inFrustum) {
						visibleNow.push(annotation);
					}
				}

				return expand;
			} else {
				//annotation.display = (screenPos.z >= -1 && screenPos.z <= 1);
				let inFrustum = (screenPos.z >= -1 && screenPos.z <= 1);
				if (inFrustum) {
					visibleNow.push(annotation);
				}
			}

		});

		let notVisibleAnymore = new Set(this.visibleAnnotations);
		for (let annotation of visibleNow) {
			annotation.display = true;

			notVisibleAnymore.delete(annotation);
		}
		this.visibleAnnotations = visibleNow;

		for (let annotation of notVisibleAnymore) {
			annotation.display = false;
		}

	}

	updateMaterialDefaults(pointcloud) {
		// PROBLEM STATEMENT:
		// * [min, max] of intensity, source id, etc. are computed as point clouds are loaded
		// * the point cloud material won't know the range it should use until some data is loaded
		// * users can modify the range at runtime, but sensible default ranges should be
		//   applied even if no GUI is present
		// * display ranges shouldn't suddenly change even if the actual range changes over time.
		//   e.g. the root node has intensity range [1, 478]. One of the descendants increases range to
		//   [0, 2047]. We should not automatically change to the new range because that would result
		//   in sudden and drastic changes of brightness. We should adjust the min/max of the sidebar slider.

		const material = pointcloud.material;

		const attIntensity = pointcloud.getAttribute("intensity");

		if (attIntensity != null && material.intensityRange[0] === Infinity) {
			material.intensityRange = [...attIntensity.range];
		}

		// const attIntensity = pointcloud.getAttribute("intensity");
		// if(attIntensity && material.intensityRange[0] === Infinity){
		// 	material.intensityRange = [...attIntensity.range];
		// }

		// let attributes = pointcloud.getAttributes();

		// for(let attribute of attributes.attributes){
		// 	if(attribute.range){
		// 		let range = [...attribute.range];
		// 		material.computedRange.set(attribute.name, range);
		// 		//material.setRange(attribute.name, range);
		// 	}
		// }


	}

	//checking and updating all items in the scene according to the viewer app
	update(delta, timestamp) {

		if (Potree.measureTimings) performance.mark("update-start");

		this.dispatchEvent({
			type: 'update_start',
			delta: delta,
			timestamp: timestamp
		});


		const scene = this.scene;
		const camera = scene.getActiveCamera();
		const visiblePointClouds = this.scene.pointclouds.filter(pc => pc.visible)

		Potree.pointLoadLimit = Potree.pointBudget * 2;

		const lTarget = camera.position
			.clone()
			.add(camera.getWorldDirection(new Vector3()).multiplyScalar(1000));
		this.scene.directionalLight.position.copy(camera.position);
		this.scene.directionalLight.lookAt(lTarget);


		for (let pointcloud of visiblePointClouds) {//POINTCLOUDS UPDATES

			pointcloud.showBoundingBox = this.showBoundingBox;
			pointcloud.generateDEM = this.generateDEM;
			pointcloud.minimumNodePixelSize = this.minNodeSize;

			let material = pointcloud.material;

			material.uniforms.uFilterReturnNumberRange.value =
				this.filterReturnNumberRange;
			material.uniforms.uFilterNumberOfReturnsRange.value =
				this.filterNumberOfReturnsRange;
			material.uniforms.uFilterGPSTimeClipRange.value =
				this.filterGPSTimeRange;
			material.uniforms.uFilterPointSourceIDClipRange.value =
				this.filterPointSourceIDRange;

			material.classification = this.classifications;
			material.recomputeClassification();

			this.updateMaterialDefaults(pointcloud);
		}

		{//BOUNDING BOXES UPDATES
			if (this.showBoundingBox) {
				let bbRoot = this.scene.scene.getObjectByName(
					"potree_bounding_box_root");
				if (!bbRoot) {
					let node = new Object3D();
					node.name = "potree_bounding_box_root";
					this.scene.scene.add(node);
					bbRoot = node;
				}

				let visibleBoxes = [];
				for (let pointcloud of this.scene.pointclouds) {
					for (let node of pointcloud.visibleNodes.filter(
						vn => vn.boundingBoxNode !== undefined)) {
						let box = node.boundingBoxNode;
						visibleBoxes.push(box);
					}
				}

				bbRoot.children = visibleBoxes;
			}
		}

		if (!this.freeze) {
			let result = Potree.updatePointClouds(
				scene.pointclouds,
				camera,
				this.renderer);


			// DEBUG - ONLY DISPLAY NODES THAT INTERSECT MOUSE
			//if(false){

			//	let renderer = viewer.renderer;
			//	let mouse = viewer.inputHandler.mouse;

			//	let nmouse = {
			//		x: (mouse.x / renderer.domElement.clientWidth) * 2 - 1,
			//		y: -(mouse.y / renderer.domElement.clientHeight) * 2 + 1
			//	};

			//	let pickParams = {};

			//	//if(params.pickClipped){
			//	//	pickParams.pickClipped = params.pickClipped;
			//	//}

			//	pickParams.x = mouse.x;
			//	pickParams.y = renderer.domElement.clientHeight - mouse.y;

			//	let raycaster = new Raycaster();
			//	raycaster.setFromCamera(nmouse, camera);
			//	let ray = raycaster.ray;

			//	for(let pointcloud of scene.pointclouds){
			//		let nodes = pointcloud.nodesOnRay(pointcloud.visibleNodes, ray);
			//		pointcloud.visibleNodes = nodes;

			//	}
			//}

			// const tStart = performance.now();
			// const worldPos = new Vector3();
			// const camPos = viewer.scene.getActiveCamera().getWorldPosition(new Vector3());
			// let lowestDistance = Infinity;
			// let numNodes = 0;

			// viewer.scene.scene.traverse(node => {
			// 	node.getWorldPosition(worldPos);

			// 	const distance = worldPos.distanceTo(camPos);

			// 	lowestDistance = Math.min(lowestDistance, distance);

			// 	numNodes++;

			// 	if(Number.isNaN(distance)){
			// 		console.error(":(");
			// 	}
			// });
			// const duration = (performance.now() - tStart).toFixed(2);

			// Potree.debug.computeNearDuration = duration;
			// Potree.debug.numNodes = numNodes;

			//console.log(lowestDistance.toString(2), duration);

			const tStart = performance.now();
			const campos = camera.position;
			let closestImage = Infinity;
			for (const images of this.scene.orientedImages) {
				for (const image of images.images) {
					const distance = image.mesh.position.distanceTo(campos);

					closestImage = Math.min(closestImage, distance);
				}
			}
			const tEnd = performance.now();

			if (result.lowestSpacing !== Infinity) {
				let near = result.lowestSpacing * 10.0;
				let far = -this.getBoundingBox().applyMatrix4(camera.matrixWorldInverse).min.z;

				far = Math.max(far * 1.5, 10000);
				near = Math.min(100.0, Math.max(0.01, near));
				near = Math.min(near, closestImage);
				far = Math.max(far, near + 10000);

				if (near === Infinity) {
					near = 0.1;
				}

				camera.near = near;
				camera.far = far;
			} else {
				// don't change near and far in this case
			}

			if (this.scene.cameraMode == CameraMode.ORTHOGRAPHIC) {
				camera.near = -camera.far;
			}
		}

		this.scene.cameraP.fov = this.fov;

		let controls = this.getControls();

		if (controls.enabled) {
			if (controls === this.deviceControls) {
				this.controls.setScene(scene);
				this.controls.update(delta);

				this.scene.cameraP.position.copy(scene.view.position);
				this.scene.cameraO.position.copy(scene.view.position);
			} else if (controls !== null) {
				controls.setScene(scene);
				controls.update(delta);

				if (typeof debugDisabled === "undefined") {
					this.scene.cameraP.position.copy(scene.view.position);
					this.scene.cameraP.rotation.order = "ZXY";
					this.scene.cameraP.rotation.x = Math.PI / 2 + this.scene.view.pitch;
					this.scene.cameraP.rotation.z = this.scene.view.yaw;
				}

				this.scene.cameraO.position.copy(scene.view.position);
				this.scene.cameraO.rotation.order = "ZXY";
				this.scene.cameraO.rotation.x = Math.PI / 2 + this.scene.view.pitch;
				this.scene.cameraO.rotation.z = this.scene.view.yaw;
			}
		}



		camera.updateMatrix();
		camera.updateMatrixWorld();
		camera.matrixWorldInverse.copy(camera.matrixWorld).invert();

		{
			if (this._previousCamera === undefined) {
				this._previousCamera = this.scene.getActiveCamera().clone();
				this._previousCamera.rotation.copy(this.scene.getActiveCamera().rotation);
			}

			if (!this._previousCamera.matrixWorld.equals(camera.matrixWorld)) {
				this.dispatchEvent({
					type: "camera_changed",
					previous: this._previousCamera,
					camera: camera
				});
			} else if (!this._previousCamera.projectionMatrix.equals(camera.projectionMatrix)) {
				this.dispatchEvent({
					type: "camera_changed",
					previous: this._previousCamera,
					camera: camera
				});
			}

			this._previousCamera = this.scene.getActiveCamera().clone();
			this._previousCamera.rotation.copy(this.scene.getActiveCamera().rotation);

		}

		// VOLUMEs AND MIXED VOLUMES
		{ // add the volumes and mixed volues as well

			//discard unused
			let mixedFilters = this.scene.mixedFilters.filter(filt => {
				if (!filt.visible || !filt.initialized) return false;
				if (filt.clip !== undefined && !filt.clip) return false;
				return true;
			});

			/////////////////////////
			//geoemtric primitives
			let boxes = [];
			let spheres = [];
			let tetBoxes = [];
			let tetVolumeBoxCounts = [];

			let clipPolygons = [];

			let profileBoxes = [];

			//additions
			// line segments
			let lineDistanceRenderers = [];//for rendering using capsule distance around a segment. All line segments are within an array
			//filters have to be adapted this new rendering queue.into


			// Maintain exact order of box volumes matching mixedFilters sequence,
			// so shader's boxFilterIndex aligns precisely with clipBoxes
			for (let filt of mixedFilters) {
				if (filt && (filt.intType === FilterIntType.BOXVOLUME || filt.intType === FilterIntType.LINEBOXVOLUME)) {
					if (!boxes.includes(filt)) {
						boxes.push(filt);
					}
				}
				if (filt && (filt.intType === FilterIntType.SPHEREVOLUME)) {
					if (!spheres.includes(filt)) {
						spheres.push(filt);
					}
				} if (filt && (filt.intType === FilterIntType.TETBOXVOLUME)) {//addingtetboxvolume filters to the processing queue
					if (filt.boxes && Array.isArray(filt.boxes) && filt.boxes.length > 0) {
						let count = 0;
						for (let b of filt.boxes) {
							if (!tetBoxes.includes(b)) {
								tetBoxes.push(b);
								count++;
							}
						}
						tetVolumeBoxCounts.push(count);
					} else if (!tetBoxes.includes(filt)) {
						tetBoxes.push(filt);
						tetVolumeBoxCounts.push(1);
					}
				}
			}


			//////////////
			//CLIP POLYGONS
			for (let filt of mixedFilters) {
				if (filt && (filt.intType === FilterIntType.POLYGON || filt.intType === FilterIntType.POLYGONVOLUME)) {
					if (!clipPolygons.includes(filt)) {
						clipPolygons.push(filt);
					}
				}
			}

			//////////////
			//RENDER FILTERs are logical filters but with textures
			//float values are used here to create the texture array if required,
			for (let filt of mixedFilters) {
				if (filt && (filt.intType === FilterIntType.LOGICAL && filt.operator === FilterOperationType.CAPSULE_DISTANCE)) {
					if (!lineDistanceRenderers.includes(filt)) {
						lineDistanceRenderers.push(filt);
					}
				}
			}


			//GATHERING PROFILE BOXES
			for (let profile of this.scene.profiles) {
				profileBoxes.push(...profile.boxes);
			}

			//GATHERING segment lines: Means from a given list in the scene or somewhere, extract all coordinates into a  2d array
			// for (let profile of this.scene.profiles) {
			// 	profileBoxes.push(...profile.boxes);
			// }



			// gATHERING THE OTHER NON MIXED FILTERS
			for (let vol of this.scene.volumes) {
				if (vol && vol.clip && vol.visible && !boxes.includes(vol) && !vol.isTetrahedralVolume && !vol.isTetrahedralBoxVolume && !vol.isTetrahedralLineVolume && vol.intType !== FilterIntType.TETBOXVOLUME && vol.intType !== FilterIntType.SPHEREVOLUME) {
					boxes.push(vol);
				}
			}



			///////////////////////////////////////////////////////////////////////
			// Storing info per primitive type
			// CLIPBOXES,
			let degenerate = (box) => box.matrixWorld.determinant() !== 0;
			let clipBoxes = boxes.filter(degenerate).map(box => {
				box.updateMatrixWorld();
				let boxInverse = box.matrixWorld.clone().invert();//added for clipProfileBoxes
				let boxPosition = box.getWorldPosition(new Vector3());
				return {box: box, inverse: boxInverse, position: boxPosition};
			});
			///////////////////////////////////////////////////////////////////////
			// CLIPSPHERES
			let clipSpheres = spheres.filter(degenerate).map(sphere => {
				sphere.updateMatrixWorld();
				let inverse = sphere.matrixWorld.clone().invert();//added for clipProfileBoxes
				let position = sphere.getWorldPosition(new Vector3());
				return {sphere: sphere, inverse: inverse, position: position};
			});
			///////////////////////////////////////////////////////////////////////
			// CLIPTETRAHEDRONS
			//is not sphere, so its a set of coordinates and maybe indices
			let clipTetrahedrals = tetBoxes.filter(degenerate).map(tet => {
				tet.updateMatrixWorld();//as an object
				let inverse = tet.matrixWorld.clone().invert();//
				let position = tet.getWorldPosition(new Vector3());
				//tet itself is the volumeObject, and it has multiple stuff
				return {tet: tet, inverse: inverse, position: position};
			});

			///////////////////////////////////////////////////////////////////////
			// CLIPPROFILEBOXES
			// profile segments
			let clipProfileBoxes = profileBoxes.filter(degenerate).map(box => {
				box.updateMatrixWorld();
				let boxInverse = box.matrixWorld.clone().invert();
				let boxPosition = box.getWorldPosition(new Vector3());

				return {box: box, inverse: boxInverse, position: boxPosition};
			});

			//CLIP POYGONS
			//GATHERING POLYGONS
			//TO DO, STANDARDIZE CODE WITH OTHER TyPES
			for (let vol of this.scene.polygonClipVolumes) {
				if (vol && vol.initialized && vol.visible && !clipPolygons.includes(vol)) {
					clipPolygons.push(vol);
				}
			}



			//to do update clipPlanes from pointorama for planeTools
			/////////////////////////////
			/**
			let planes = [];
			// Add planes with clipTasks
			planes.push(...this.scene.planes.filter(p => p.clipTask !== ClipTask.NONE));
			let planeDegenerate = plane => plane.matrixWorld.determinant() !== 0;
			let clipPlanes = planes.filter(planeDegenerate).map(plane => {
			  plane.updateMatrixWorld();
			  let planeInverse = plane.matrixWorld.clone().invert();
			  let planePosition = plane.getWorldPosition(new Vector3());
			  return {plane: plane, inverse: planeInverse, position: planePosition};
			});
				*/



			// SET DATA TO POINTCLOUD MATERIAL PER TYPE
			// Hardcoded inPointCloudMaterial.js
			for (let pointcloud of visiblePointClouds) {
				pointcloud.material.setClipBoxes(clipBoxes);//selection std volumes only
				pointcloud.material.setClipPolygons(clipPolygons, this.clippingTool.maxPolygonVertices);//selection polygons only
				//additional clipping must be added here
				pointcloud.material.setClipSpheres(clipSpheres);
				pointcloud.material.setClipTetrahedralBox(clipTetrahedrals, tetVolumeBoxCounts);
				pointcloud.material.setClipProfileBoxes(clipProfileBoxes);//profiles only, taken out from clipBoxes

				pointcloud.material.clipTask = this.clipTask;
				pointcloud.material.clipMethod = this.clipMethod;



				//////////
				//added for classification and segmentation
				//const pointCloudPointClusters = this.scene.pointClusters.map(cluster => cluster.filterSegmentsByPointCloud(pointcloud.identifier));
				const pointCloudPointClusters = this.scene.pointClusters.filter(pc => pc.visible).map(//TODO take identifier from some other place or default it
					cluster => {
						let identifier = pointcloud.dataId || pointcloud.identifier || pointcloud.id || 0;
						return cluster.filterSegmentsByPointCloud(identifier);
					}
				);
				pointcloud.material.setPointClusters(pointCloudPointClusters);
				//pointcloud.material.setClipPlanes(clipPlanes);

				////////////////// setting data for renderer

				//this should set tht texture data only
				pointcloud.material.setLineDistanceRenderers(lineDistanceRenderers);//has to set its own data as texture, so


			}
		}




		{//commit all the mixed filters now that data is being set
			//1) retrieve mixed filter list, may be redundant
			let mixedFilters = this.scene.mixedFilters.filter(filt => {
				if (!filt.visible || !filt.initialized) return false;
				if (filt.clip !== undefined && !filt.clip) return false;
				return true;
			});
			for (let pointcloud of visiblePointClouds) {
				pointcloud.material.setMixedFilters(mixedFilters);//joint list of filters, spatial and logical, and others. Set defines only when changed.
			}

		}




		///////////////////////need to fix profiles, either adding them to mixed filters or to separate list
		//so far they get into








		// //custom BOXES have different behaviour
		// { // update clip boxes made outside the potree code. Instance is not checked



		// 	let clipPolygons = this.scene.polygonClipVolumes.filter(vol => vol.initialized && vol.visible);//checking visilibity to avoid/ignore it

		// 	//to do update clipPlanes from pointorama for planeTools
		// 	/////////////////////////////
		// 	/**
		// 	let planes = [];
		// 	// Add planes with clipTasks
		// 	planes.push(...this.scene.planes.filter(p => p.clipTask !== ClipTask.NONE));
		// 	let planeDegenerate = plane => plane.matrixWorld.determinant() !== 0;
		// 	let clipPlanes = planes.filter(planeDegenerate).map(plane => {
		// 	  plane.updateMatrixWorld();
		// 	  let planeInverse = plane.matrixWorld.clone().invert();
		// 	  let planePosition = plane.getWorldPosition(new Vector3());
		// 	  return {plane: plane, inverse: planeInverse, position: planePosition};
		// 	});
		// 		*/

		// 	if (clipBoxes.length > 0 || clipPolygons.length > 0) {//this overrides in built poygon and box clips, but mostly, append then

		// 		// set clip volumes in material
		// 		for (let pointcloud of visiblePointClouds) {//custom boxes will require custom  actions

		// 			//will require clipBoxesColors


		// 			pointcloud.material.setClipBoxes(pointcloud.material.clipBoxes.concat(clipBoxes));
		// 			pointcloud.material.setClipPolygons(clipPolygons, this.clippingTool.maxPolygonVertices);
		// 			pointcloud.material.clipTask = this.clipTask;
		// 			pointcloud.material.clipMethod = this.clipMethod;

		// 			//added for classification and segmentation
		// 			//const pointCloudPointClusters = this.scene.pointClusters.map(cluster => cluster.filterSegmentsByPointCloud(pointcloud.identifier));

		// 			const pointCloudPointClusters = this.scene.pointClusters.map(//TODO take identifier from some other place or default it
		// 				cluster => {
		// 					let identifier = pointcloud.dataId || pointcloud.identifier || pointcloud.id || 0;
		// 					return cluster.filterSegmentsByPointCloud(identifier);
		// 				}
		// 			);

		// 			pointcloud.material.setPointClusters(pointCloudPointClusters);
		// 			//pointcloud.material.setClipPlanes(clipPlanes);

		// 		}
		// 	}
		// }
		//}//end of custom boxes, i.e. custom value changes


		{
			for (let pointcloud of visiblePointClouds) {
				pointcloud.material.elevationGradientRepeat = this.elevationGradientRepeat;
			}
		}

		////////////////updating related tools, associated to navigation cube
		{ // update navigation cube
			this.navigationCube.update(camera.rotation);//measuring tool is updated,
		}

		this.updateAnnotations();

		if (this.mapView) {
			this.mapView.update(delta);
			if (this.mapView.sceneProjection) {
				// $("#potree_map_toggle").css("display", "block");
				document.getElementById("potree_map_toggle").style.display = "block";

			}
		}

		//this global variable TWEEN is outdated and shoudl be updated per groups as 24.0
		// TWEEN.update(timestamp);
		this.TWEENGROUP.update(timestamp);

		this.dispatchEvent({
			type: 'update',
			delta: delta,
			timestamp: timestamp
		});

		if (Potree.measureTimings) {
			performance.mark("update-end");
			performance.measure("update", "update-start", "update-end");
		}
	}

	//multiple pointcloud renderers exist, depending on the quality settings
	getPRenderer() {
		if (this.useHQ) {
			if (!this.hqRenderer) {
				this.hqRenderer = new HQSplatRenderer(this);
			}
			this.hqRenderer.useEDL = this.useEDL;

			return this.hqRenderer;
		} else {
			if (this.useEDL && Features.SHADER_EDL.isSupported()) {
				if (!this.edlRenderer) {
					this.edlRenderer = new EDLRenderer(this);
				}

				return this.edlRenderer;
			} else {
				if (!this.potreeRenderer) {
					this.potreeRenderer = new PotreeRenderer(this);
				}

				return this.potreeRenderer;
			}
		}
	}

	renderVR() {

		let renderer = this.renderer;

		renderer.setClearColor(0x550000, 0);
		renderer.clear();

		let xr = renderer.xr;
		let dbg = new PerspectiveCamera();
		let xrCameras = xr.getCamera(dbg);

		if (xrCameras.cameras.length !== 2) {
			return;
		}

		let makeCam = this.vrControls.getCamera.bind(this.vrControls);

		{ // clear framebuffer
			if (viewer.background === "skybox") {
				renderer.setClearColor(0xff0000, 1);
			} else if (viewer.background === "gradient") {
				renderer.setClearColor(0x112233, 1);
			} else if (viewer.background === "black") {
				renderer.setClearColor(0x000000, 1);
			} else if (viewer.background === "white") {
				renderer.setClearColor(0xFFFFFF, 1);
			} else {
				renderer.setClearColor(0x000000, 0);
			}

			renderer.clear();
		}

		// render background
		if (this.background === "skybox") {
			let {skybox} = this;

			let cam = makeCam();
			skybox.camera.rotation.copy(cam.rotation);
			skybox.camera.fov = cam.fov;
			skybox.camera.aspect = cam.aspect;

			// let dbg = new Object3D();
			let dbg = skybox.parent;
			// dbg.up.set(0, 0, 1);
			dbg.rotation.x = Math.PI / 2;

			// skybox.camera.parent = dbg;
			// dbg.children.push(skybox.camera);

			dbg.updateMatrix();
			dbg.updateMatrixWorld();

			skybox.camera.updateMatrix();
			skybox.camera.updateMatrixWorld();
			skybox.camera.updateProjectionMatrix();

			renderer.render(skybox.scene, skybox.camera);
			// renderer.render(skybox.scene, cam);
		} else if (this.background === "gradient") {
			// renderer.render(this.scene.sceneBG, this.scene.cameraBG);
		}

		this.renderer.xr.getSession().updateRenderState({
			depthNear: 0.1,
			depthFar: 10000
		});

		let cam = null;
		let view = null;

		{ // render world scene
			cam = makeCam();
			cam.position.z -= 0.8 * cam.scale.x;
			cam.parent = null;
			// cam.near = 0.05;
			cam.near = viewer.scene.getActiveCamera().near;
			cam.far = viewer.scene.getActiveCamera().far;
			cam.updateMatrix();
			cam.updateMatrixWorld();

			this.scene.scene.updateMatrix();
			this.scene.scene.updateMatrixWorld();
			this.scene.scene.matrixAutoUpdate = false;

			let camWorld = cam.matrixWorld.clone();
			view = camWorld.clone().invert();
			this.scene.scene.matrix.copy(view);
			this.scene.scene.matrixWorld.copy(view);

			cam.matrix.identity();
			cam.matrixWorld.identity();
			cam.matrixWorldInverse.identity();

			renderer.render(this.scene.scene, cam);

			this.scene.scene.matrixWorld.identity();

		}

		for (let pointcloud of this.scene.pointclouds) {

			let viewport = xrCameras.cameras[0].viewport;

			pointcloud.material.useEDL = false;
			pointcloud.screenHeight = viewport.height;
			pointcloud.screenWidth = viewport.width;

			// automatically switch to paraboloids because they cause far less flickering in VR,
			// when point sizes are larger than around 2 pixels
			// if(Features.SHADER_INTERPOLATION.isSupported()){
			// 	pointcloud.material.shape = Potree.PointShape.PARABOLOID;
			// }
		}

		// render point clouds
		for (let xrCamera of xrCameras.cameras) {

			let v = xrCamera.viewport;
			renderer.setViewport(v.x, v.y, v.width, v.height);

			// xrCamera.fov = 90;

			{ // estimate VR fov
				let proj = xrCamera.projectionMatrix;
				let inv = proj.clone().invert();

				let p1 = new Vector4(0, 1, -1, 1).applyMatrix4(inv);
				let rad = p1.y
				let fov = 180 * (rad / Math.PI);

				xrCamera.fov = fov;
			}

			for (let pointcloud of this.scene.pointclouds) {
				const {material} = pointcloud;
				material.useEDL = false;
			}

			let vrWorld = view.clone().invert();
			vrWorld.multiply(xrCamera.matrixWorld);
			let vrView = vrWorld.clone().invert();

			this.pRenderer.render(this.scene.scenePointCloud, xrCamera, null, {
				viewOverride: vrView,
			});

		}

		{ // render VR scene
			let cam = makeCam();
			cam.parent = null;

			renderer.render(this.sceneVR, cam);
		}

		renderer.resetState();

	}

	renderDefault() {
		let pRenderer = this.getPRenderer();

		{ // resize
			const sidebarOffset = this._sidebarOpen ? 300 : 0;
			const width = this.scaleFactor * (this.renderArea.clientWidth - sidebarOffset);
			const height = this.scaleFactor * this.renderArea.clientHeight;

			this.renderer.setSize(width, height);
			const pixelRatio = this.renderer.getPixelRatio();
			const aspect = width / height;

			const scene = this.scene;

			scene.cameraP.aspect = aspect;
			scene.cameraP.updateProjectionMatrix();

			let frustumScale = this.scene.view.radius;
			scene.cameraO.left = -frustumScale;
			scene.cameraO.right = frustumScale;
			scene.cameraO.top = frustumScale * 1 / aspect;
			scene.cameraO.bottom = -frustumScale * 1 / aspect;
			scene.cameraO.updateProjectionMatrix();

			scene.cameraScreenSpace.top = 1 / aspect;
			scene.cameraScreenSpace.bottom = -1 / aspect;
			scene.cameraScreenSpace.updateProjectionMatrix();
		}

		pRenderer.clear();

		pRenderer.render(this.renderer);//everything  gets updated, including viewer.scene.scene
		this.renderer.render(this.overlay, this.overlayCamera);
	}

	render() {
		if (Potree.measureTimings) performance.mark("render-start");

		try {

			const vrActive = this.renderer.xr.isPresenting;

			if (vrActive) {
				this.renderVR();
			} else {
				this.renderDefault();
			}

		} catch (e) {
			this.onCrash(e);
		}

		if (Potree.measureTimings) {
			performance.mark("render-end");
			performance.measure("render", "render-start", "render-end");
		}
	}

	resolveTimings(timestamp) {
		if (Potree.measureTimings) {
			if (!this.toggle) {
				this.toggle = timestamp;
			}
			let duration = timestamp - this.toggle;
			if (duration > 1000.0) {

				let measures = performance.getEntriesByType("measure");

				let names = new Set();
				for (let measure of measures) {
					names.add(measure.name);
				}

				let groups = new Map();
				for (let name of names) {
					groups.set(name, {
						measures: [],
						sum: 0,
						n: 0,
						min: Infinity,
						max: -Infinity
					});
				}

				for (let measure of measures) {
					let group = groups.get(measure.name);
					group.measures.push(measure);
					group.sum += measure.duration;
					group.n++;
					group.min = Math.min(group.min, measure.duration);
					group.max = Math.max(group.max, measure.duration);
				}

				let glQueries = Potree.resolveQueries(this.renderer.getContext());
				for (let [key, value] of glQueries) {

					let group = {
						measures: value.map(v => {return {duration: v}}),
						sum: value.reduce((a, i) => a + i, 0),
						n: value.length,
						min: Math.min(...value),
						max: Math.max(...value)
					};

					let groupname = `[tq] ${key}`;
					groups.set(groupname, group);
					names.add(groupname);
				}

				for (let [name, group] of groups) {
					group.mean = group.sum / group.n;
					group.measures.sort((a, b) => a.duration - b.duration);

					if (group.n === 1) {
						group.median = group.measures[0].duration;
					} else if (group.n > 1) {
						group.median = group.measures[parseInt(group.n / 2)].duration;
					}

				}

				let cn = Array.from(names).reduce((a, i) => Math.max(a, i.length), 0) + 5;
				let cmin = 10;
				let cmed = 10;
				let cmax = 10;
				let csam = 6;

				let message = ` ${"NAME".padEnd(cn)} |`
					+ ` ${"MIN".padStart(cmin)} |`
					+ ` ${"MEDIAN".padStart(cmed)} |`
					+ ` ${"MAX".padStart(cmax)} |`
					+ ` ${"SAMPLES".padStart(csam)} \n`;
				message += ` ${"-".repeat(message.length)}\n`;

				names = Array.from(names).sort();
				for (let name of names) {
					let group = groups.get(name);
					let min = group.min.toFixed(3);
					let median = group.median.toFixed(3);
					let max = group.max.toFixed(3);
					let n = group.n;

					message += ` ${name.padEnd(cn)} |`
						+ ` ${min.padStart(cmin)} |`
						+ ` ${median.padStart(cmed)} |`
						+ ` ${max.padStart(cmax)} |`
						+ ` ${n.toString().padStart(csam)}\n`;
				}
				message += `\n`;
				console.log(message);

				performance.clearMarks();
				performance.clearMeasures();
				this.toggle = timestamp;
			}
		}
	}

	//this is the main loop
	//at every cicle, additional objects are updated before being rendered,
	//in particular, all objects within viewer.scene.scene
	loop(timestamp) {

		if (this.stats) {
			this.stats.begin();
		}

		if (Potree.measureTimings) {
			performance.mark("loop-start");
		}
		//this.updateCurrentPosition();// Assuming a valid projection and camera position, updates the current position in both wgs84 and ecef, easing the general handling
		this.updateCameraPosition();//updates the camera position, easing the general handling


		// Update registered items before general potree items
		this.triggerUpdates();//added by jguerrer
		this.update(this.clock.getDelta(), timestamp);// <------- Updates al data but not renders yet
		///////////////////////////////
		this.render();//calls potreeRenderer, which renders all available scenes, includes prerenderers within the Potree contrxt
		//////////////////////////////////
		this.extraRenderers(timestamp)//added by jguerrer to enable Cesium extra render, requires an extra attr




		// let vrActive = viewer.renderer.xr.isPresenting;
		// if(vrActive){
		// 	this.update(this.clock.getDelta(), timestamp);
		// 	this.render();
		// }else{

		// 	this.update(this.clock.getDelta(), timestamp);
		// 	this.render();
		// }


		if (Potree.measureTimings) {
			performance.mark("loop-end");
			performance.measure("loop", "loop-start", "loop-end");
		}

		this.resolveTimings(timestamp);

		Potree.framenumber++;

		if (this.stats) {
			this.stats.end();
		}
	}

	postError(content, params = {}) {
		let message = this.postMessage(content, params);

		message.element.classList.add("potree_message_error");

		return message;
	}

	postMessage(content, params = {}) {
		let message = new Message(content);

		let animationDuration = 100;

		message.element.style.display = "none";
		message.elClose.addEventListener("click", () => {
			slideToggle(message.element, animationDuration, () => {
				message.element.remove();
			});

			let index = this.messages.indexOf(message);
			if (index >= 0) {
				this.messages.splice(index, 1);
			}
		});

		this.elMessages.prepend(message.element);

		slideToggle(message.element, animationDuration);

		this.messages.push(message);

		if (params.duration !== undefined) {
			let fadeDuration = 500;
			let slideOutDuration = 200;
			setTimeout(() => {
				message.element.style.transition = `opacity ${fadeDuration}ms`;
				message.element.style.opacity = "0";
				setTimeout(() => {
					slideToggle(message.element, slideOutDuration, () => {
						message.element.remove();
					});
				}, fadeDuration);
			}, params.duration)
		}

		return message;
	}


	dispose() {
		try {
			console.log('Disposing viewer...');

			// Stop animation loop
			this.renderer.setAnimationLoop(null);

			// Dispose of controls
			if (this.controls) {
				this.controls.enabled = false;
				if (this.controls.dispose) this.controls.dispose();
			}
			if (this.fpControls) {
				this.fpControls.enabled = false;
				if (this.fpControls.dispose) this.fpControls.dispose();
			}
			if (this.orbitControls) {
				this.orbitControls.enabled = false;
				if (this.orbitControls.dispose) this.orbitControls.dispose();
			}
			if (this.earthControls) {
				this.earthControls.enabled = false;
				if (this.earthControls.dispose) this.earthControls.dispose();
			}
			if (this.deviceControls) {
				this.deviceControls.enabled = false;
				if (this.deviceControls.dispose) this.deviceControls.dispose();
			}
			if (this.vrControls) {
				this.vrControls.enabled = false;
				if (this.vrControls.dispose) this.vrControls.dispose();
			}

			// Clear TWEEN animations
			TWEEN.removeAll();

			// Dispose of scene and its contents recursively
			if (this.scene) {
				// Dispose point clouds with their geometries and materials
				for (let pointcloud of this.scene.pointclouds) {
					if (pointcloud.dispose) {
						pointcloud.dispose();
					}
					// Dispose geometry
					if (pointcloud.geometry && pointcloud.geometry.dispose) {
						pointcloud.geometry.dispose();
					}
					// Dispose material
					if (pointcloud.material && pointcloud.material.dispose) {
						pointcloud.material.dispose();
					}
				}
				this.scene.pointclouds = [];

				// Dispose Three.js scenes recursively
				this.disposeSceneRecursive(this.scene.scene);
				this.disposeSceneRecursive(this.scene.scenePointCloud);
				this.disposeSceneRecursive(this.scene.sceneBG);
				this.disposeSceneRecursive(this.overlay);
				this.disposeSceneRecursive(this.sceneVR);

				// Clear scene references
				this.scene.scene = null;
				this.scene.scenePointCloud = null;
				this.scene.sceneBG = null;
			}

			// Dispose VR scene
			if (this.sceneVR) {
				this.disposeSceneRecursive(this.sceneVR);
				this.sceneVR = null;
			}

			// Dispose overlay scene
			if (this.overlay) {
				this.disposeSceneRecursive(this.overlay);
				this.overlay = null;
			}

			// Dispose renderers
			if (this.potreeRenderer && this.potreeRenderer.dispose) {
				this.potreeRenderer.dispose();
			}
			if (this.edlRenderer && this.edlRenderer.dispose) {
				this.edlRenderer.dispose();
			}
			if (this.hqRenderer && this.hqRenderer.dispose) {
				this.hqRenderer.dispose();
			}
			if (this.pRenderer && this.pRenderer.dispose) {
				this.pRenderer.dispose();
			}

			// Dispose WebGL renderer thoroughly
			if (this.renderer) {
				// Dispose render targets
				this.renderer.getRenderTarget()?.dispose();

				// Clear WebGL state
				this.renderer.state.reset();

				// Dispose WebGL renderer
				this.renderer.dispose();

				// Force context loss to free GPU memory
				const gl = this.renderer.getContext();
				if (gl && gl.getExtension('WEBGL_lose_context')) {
					gl.getExtension('WEBGL_lose_context').loseContext();
				}

				this.renderer.forceContextLoss();
			}

			// Dispose cameras
			this.disposeCamera(this.scene?.cameraP);
			this.disposeCamera(this.scene?.cameraO);
			this.disposeCamera(this.scene?.cameraBG);
			this.disposeCamera(this.scene?.cameraScreenSpace);
			this.disposeCamera(this._ecefPerspectiveCamera);
			this.disposeCamera(this._ecefOrthographicCamera);
			this.disposeCamera(this.shadowTestCam);
			this.disposeCamera(this.overlayCamera);

			// Dispose skybox
			if (this.skybox) {
				this.disposeSceneRecursive(this.skybox.scene);
				this.disposeCamera(this.skybox.camera);
				this.skybox = null;
			}

			// Dispose tools
			this.disposeTool(this.annotationTool);
			this.disposeTool(this.measuringTool);
			this.disposeTool(this.profileTool);
			this.disposeTool(this.volumeTool);
			this.disposeTool(this.tetrahedralBoxTool);
			this.disposeTool(this.clippingTool);
			this.disposeTool(this.transformationTool);
			this.disposeTool(this.clusterTool);
			this.disposeTool(this.selectionTool);
			this.disposeTool(this.navigationCube);
			this.disposeTool(this.compass);

			// Dispose extra tools
			for (let tool of this.extraTools) {
				this.disposeTool(tool);
			}

			// Clear custom arrays
			this.customUpdates = [];  //outside potree renderer and pre potree renderer
			this.ecefRenderers = [];  //within potree renderer

			this.extraRenders = [];//outside potreeRendered

			this.preRenderers = [];  //within potree renderer   used by preRender
			this.postRenderers = [];  //within potree renderer, used by postRender

			this.extraTools = [];



			// Dispose GUI elements
			if (this.sidebar && this.sidebar.dispose) {
				this.sidebar.dispose();
			}
			if (this.mapView && this.mapView.dispose) {
				this.mapView.dispose();
			}
			if (this.profileWindow && this.profileWindow.dispose) {
				this.profileWindow.dispose();
			}

			// Remove DOM elements
			const clearContent = (selector) => {
				document.querySelectorAll(selector).forEach(el => {el.innerHTML = "";});
			};
			const removeElements = (selector) => {
				document.querySelectorAll(selector).forEach(el => el.remove());
			};

			clearContent('#potree_sidebar_container');
			removeElements('#potree_map');
			clearContent('#potree_description');
			clearContent('#potree_annotation_container');
			clearContent('#potree_quick_buttons');
			clearContent('#message_listing');
			removeElements('.annotation');
			removeElements('#profile_window');

			// Remove canvas and renderer DOM element
			if (this.renderer && this.renderer.domElement) {
				if (this.renderer.domElement.parentNode) {
					this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
				}
			}

			// Remove stats if present
			if (this.stats && this.stats.dom) {
				if (this.stats.dom.parentNode) {
					this.stats.dom.parentNode.removeChild(this.stats.dom);
				}
			}

			// Clear event listeners
			this.removeAllEventListeners();

			// Clear messages
			this.messages = [];

			// Clear performance measures
			if (typeof performance !== 'undefined') {
				performance.clearMarks();
				performance.clearMeasures();
			}

			// Dispose clock
			if (this.clock) {
				this.clock = null;
			}

			// Clear all object references
			this.scene = null;
			this.sceneVR = null;
			this.overlay = null;
			this.renderer = null;
			this.potreeRenderer = null;
			this.edlRenderer = null;
			this.hqRenderer = null;
			this.pRenderer = null;
			this.controls = null;
			this.inputHandler = null;
			this.sidebar = null;
			this.mapView = null;
			this.overlayCamera = null;
			this._ecefPerspectiveCamera = null;
			this._ecefOrthographicCamera = null;
			this.shadowTestCam = null;

			console.log('Viewer disposed successfully');

		} catch (error) {
			console.error('Error during viewer disposal:', error);
		}
	}

	// Helper method to recursively dispose Three.js scene objects
	disposeSceneRecursive(scene) {
		if (!scene) return;

		scene.traverse((child) => {
			// Dispose geometry
			if (child.geometry && child.geometry.dispose) {
				child.geometry.dispose();
			}

			// Dispose material(s)
			if (child.material) {
				if (Array.isArray(child.material)) {
					child.material.forEach(material => {
						this.disposeMaterial(material);
					});
				} else {
					this.disposeMaterial(child.material);
				}
			}

			// Dispose textures
			if (child.texture && child.texture.dispose) {
				child.texture.dispose();
			}
		});

		// Clear the scene
		while (scene.children.length > 0) {
			scene.remove(scene.children[0]);
		}
	}

	// Helper method to dispose materials and their textures
	disposeMaterial(material) {
		if (!material || !material.dispose) return;

		// Dispose textures in the material
		Object.keys(material).forEach(key => {
			const value = material[key];
			if (value && value.isTexture) {
				value.dispose();
			}
		});

		// Dispose the material itself
		material.dispose();
	}

	// Helper method to dispose cameras
	disposeCamera(camera) {
		if (!camera) return;

		// Remove from parent if attached
		if (camera.parent) {
			camera.parent.remove(camera);
		}

		// Clear references
		camera.clear?.();
	}

	// Helper method to dispose tools
	disposeTool(tool) {
		if (!tool) return;

		if (tool.dispose) {
			tool.dispose();
		}

		// Remove from scene if it has a scene reference
		if (tool.scene) {
			tool.scene = null;
		}
	}

	// Helper method to remove all event listeners
	removeAllEventListeners() {
		try {
			// Remove drag and drop listeners
			document.body.removeEventListener("dragenter", this.allowDrag);
			document.body.removeEventListener("dragover", this.allowDrag);
			document.body.removeEventListener("drop", this.dropHandler);

			// Remove canvas event listeners
			if (this.renderer && this.renderer.domElement) {
				this.renderer.domElement.removeEventListener("webglcontextlost", this.onWebGLContextLost);
				this.renderer.domElement.removeEventListener("mousedown", this.onMouseDown);
			}

			// Clear all custom event listeners from EventDispatcher
			this._listeners = {};

		} catch (error) {
			console.error('Error removing event listeners:', error);
		}
	}

};
