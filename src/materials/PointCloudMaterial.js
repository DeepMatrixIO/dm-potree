import {Shaders} from "./shaders/index.js";

import {
	AdditiveBlending,
	CanvasTexture, ClampToEdgeWrapping, Color, DataTexture, FloatType, LessEqualDepth, LinearFilter, NearestFilter,
	NoBlending, RawShaderMaterial, RedFormat, RepeatWrapping, RGBAFormat, TextureLoader
} from "three";
// import * as THREE from 'three';

// } from "../../libs/js/build/module.jsthre";
import {ElevationGradientRepeat, PointShape, PointSizeType, TreeType} from "../defines.js";
import {Utils} from "../utils.js";
import {PointCloudFilterList} from "../utils/Filter.js";
import {FilterConstListType, FilterIntType, FilterOperationType, FilterRenderOperationType} from "../utils/FilterConsts.js";
import {ClassificationScheme} from "./ClassificationScheme.js";
import {Gradients} from "./Gradients.js";


export class PointCloudMaterial extends RawShaderMaterial {
	constructor(parameters = {}) {
		super();



		this.visibleNodesTexture = Utils.generateDataTexture(
			2048,
			1,
			new Color(0xffffff)
		);
		this.visibleNodesTexture.minFilter = NearestFilter;
		this.visibleNodesTexture.magFilter = NearestFilter;

		let getValid = (a, b) => {
			if (a !== undefined) {
				return a;
			} else {
				return b;
			}
		};

		let pointSize = getValid(parameters.size, 1.0);
		let minSize = getValid(parameters.minSize, 2.0);
		let maxSize = getValid(parameters.maxSize, 50.0);
		let treeType = getValid(parameters.treeType, TreeType.OCTREE);

		this._pointSizeType = PointSizeType.FIXED;
		this._shape = PointShape.SQUARE;
		this._useClipBox = false;

		//left for pointcloud selections based on clips and filters
		this.clipBoxes = [];
		this.clipPolygons = [];
		this.pointClusters = [];
		this.clipSpheres = [];
		this.clipTetrahedralBoxes = [];

		this.lineDistanceFilters = [];
		// RGBA32F DataTexture (power-of-2 width 2048) storing packed vec4 texels for line distance filters:
		// per filter: numColors * [vec4(minD, maxD, 0, 0), vec4(r, g, b, 0)] + numVertices * [vec4(x, y, z, 0)]
		this.lineDistanceFiltersTexture = new DataTexture(
			new Float32Array(2048 * 4),
			2048,
			1,
			RGBAFormat,
			FloatType
		);
		this.lineDistanceFiltersTexture.minFilter = NearestFilter;
		this.lineDistanceFiltersTexture.magFilter = NearestFilter;
		this.lineDistanceFiltersTexture.wrapS = ClampToEdgeWrapping;
		this.lineDistanceFiltersTexture.wrapT = ClampToEdgeWrapping;
		this.lineDistanceFiltersTexture.generateMipmaps = false;
		this.lineDistanceFiltersTexture.flipY = false;
		this.lineDistanceFiltersTexture.unpackAlignment = 1;
		this.lineDistanceFiltersTexture.needsUpdate = true;
		this._lineDistanceDataKey = '';
		this._lineDistanceOrigin = [0, 0, 0];
		this._lineDistanceOriginAnchored = false;
		this._lineDistanceMaxPointSize = 0;
		this._mixedFiltersKey = '';
		this._flattenedLogicalFilters = null;


		// adding all extra arrays for filtering and custom  rendering order for clips
		this.mixedFilters = [];//arbitrary array to store either box clips, polygon clips or even filters to be applied in order, each returns true false

		//special container for profile clipping
		this.clipProfileBoxes = [];//from profiles clipboxes only

		//adding the custom filter
		//////////////////////////////  added in viewer.update and retrieved in potreeRenderer
		this.filterPackedAttributesUpdated = false;//true needs reloading
		this.filterPackedAttributes = [];//array to store array  indexes to be filtered
		this.filterList = [];//array to store filter functions to be applied in order, each returns true false
		this.integerFilterValues = [];//array to store integer values to be used for filtering
		this.floatFilterValues = [];//array to store float values to be used for filtering

		//////////////////////////////

		this._weighted = false;
		this._gradientName = 'SPECTRAL';
		this._gradient = Gradients.SPECTRAL;
		this.gradientTexture = PointCloudMaterial.generateGradientTexture(
			this._gradient
		);
		this._matcap = 'matcap.jpg';
		this.matcapTexture = Potree.PointCloudMaterial.generateMatcapTexture(
			this._matcap
		);
		this.lights = false;
		this.fog = false;
		this._treeType = treeType;
		this._useEDL = false;
		this.defines = new Map();
		this.customDefines = new Map(); //non std defines


		this.setCustomDefine("custom_range", 1);//custom rendering of extra attributes on custom range other than data range
		//		this.customDefines.set("filter_pc", '1');//filtering and custom clip rendering

		this.ranges = new Map();

		this._activeAttributeName = null;

		//added stuff
		this._defaultVisibleRangeChanged = false;

		///

		this._defaultIntensityRangeChanged = false;
		this._defaultElevationRangeChanged = false;

		{
			const [width, height] = [256, 1];
			let data = new Uint8Array(width * 4);
			let texture = new DataTexture(data, width, height, RGBAFormat);
			texture.magFilter = NearestFilter;
			texture.needsUpdate = true;

			this.classificationTexture = texture;
		}

		this.attributes = {
			position: {type: 'fv', value: []},
			color: {type: 'fv', value: []},
			normal: {type: 'fv', value: []},
			intensity: {type: 'f', value: []},
			classification: {type: 'f', value: []},
			returnNumber: {type: 'f', value: []},
			numberOfReturns: {type: 'f', value: []},
			pointSourceID: {type: 'f', value: []},
			indices: {type: 'fv', value: []},
			//[this.attributeKey]: {type: 'fv', value: []},
			seg_cluster_id: {type: 'fv', value: []},



		};

		//we may move this to the corresponding tool as this is
		//if (Potree.segmentsAttributeKey) {
		//	this.attributes[Potree.segmentsAattributeKey] = {type: 'fv', value: []};
		//}



		this.uniforms = {
			level: {type: 'f', value: 0.0},
			vnStart: {type: 'f', value: 0.0},
			spacing: {type: 'f', value: 1.0},
			blendHardness: {type: 'f', value: 2.0},
			blendDepthSupplement: {type: 'f', value: 0.0},
			fov: {type: 'f', value: 1.0},
			screenWidth: {type: 'f', value: 1.0},
			screenHeight: {type: 'f', value: 1.0},
			near: {type: 'f', value: 0.1},
			far: {type: 'f', value: 1.0},
			uColor: {type: 'c', value: new Color(0xffffff)},
			uOpacity: {type: 'f', value: 1.0},
			size: {type: 'f', value: pointSize},
			minSize: {type: 'f', value: minSize},
			maxSize: {type: 'f', value: maxSize},
			octreeSize: {type: 'f', value: 0},
			bbSize: {type: 'fv', value: [0, 0, 0]},
			elevationRange: {type: '2fv', value: [0, 0]},

			clipBoxCount: {type: 'f', value: 0},
			clipBoxes: {type: 'Matrix4fv', value: []},

			clipSphereCount: {type: "f", value: 0},
			clipSpheres: {type: 'Matrix4fv', value: []},

			clipTetrahedralBoxCount: {type: 'f', value: 0},
			clipTetVolumeBoxCounts: {type: 'iv', value: new Int32Array(16)},
			clipTetrahedralBoxes: {type: '3fv', value: []}, //packing as v3c x y z


			clipProfileBoxCount: {type: 'f', value: 0},
			clipProfileBoxes: {type: 'Matrix4fv', value: []},


			clipPolygonCount: {type: 'i', value: 0},
			clipPolygons: {type: '3fv', value: []},

			clipPolygonVCount: {type: 'iv', value: []},
			clipPolygonVP: {type: 'Matrix4fv', value: []},

			//counting the number of distance renderers and the actual filters
			uLineDistanceRenderersCount: {type: 'i', value: 0},//how many line distance rendererers are, just to toggle
			// uLineDistanceRenderers: {type: 'iv', value: []},//per-filter metadata: [operator, numVertices, floatOffset, numRanges]

			uLineDistanceTexture: {type: 't', value: this.lineDistanceFiltersTexture},//RGBA32F float DataTexture
			uLineDistanceTexWidth: {type: 'i', value: 2048},
			uLineDistMaxPointSize: {type: 'f', value: 0}, // px cap for line-distance colored points (0 = no cap)



			visibleNodes: {type: 't', value: this.visibleNodesTexture},
			pcIndex: {type: 'f', value: 0},
			gradient: {type: 't', value: this.gradientTexture},
			classificationLUT: {type: 't', value: this.classificationTexture},
			uHQDepthMap: {type: 't', value: null},
			toModel: {type: 'Matrix4f', value: []},
			diffuse: {type: 'fv', value: [1, 1, 1]},
			transition: {type: 'f', value: 0.5},

			intensityRange: {type: 'fv', value: [0, 0]},

			intensity_gbc: {type: 'fv', value: [1, 0, 0]},
			uRGB_gbc: {type: 'fv', value: [1, 0, 0]},
			// intensityGamma:		{ type: "f", value: 1 },
			// intensityContrast:	{ type: "f", value: 0 },
			// intensityBrightness:{ type: "f", value: 0 },
			// rgbGamma:			{ type: "f", value: 1 },
			// rgbContrast:		{ type: "f", value: 0 },
			// rgbBrightness:		{ type: "f", value: 0 },
			wRGB: {type: 'f', value: 1},
			wIntensity: {type: 'f', value: 0},
			wElevation: {type: 'f', value: 0},
			wClassification: {type: 'f', value: 0},
			wReturnNumber: {type: 'f', value: 0},
			wSourceID: {type: 'f', value: 0},
			useOrthographicCamera: {type: 'b', value: false},
			elevationGradientRepat: {
				type: 'i',
				value: ElevationGradientRepeat.CLAMP,
			},
			clipTask: {type: 'i', value: 1},//global variable for all objects
			clipMethod: {type: 'i', value: 1},//global variable for all objects
			uShadowColor: {type: '3fv', value: [0, 0, 0]},
			uLightColor: {type: '3fv', value: [1, 1, 1]},
			uShadowMode: {type: 'i', value: 1}, // bitmask: 1 = cast shadow, 2 = cast light, 3 = both, 0 = off
			uShadowSoftness: {type: 'f', value: 1.5}, // 0 = crisp 1-tap, >0 = 9-tap PCF texel radius
			uShadowBiasScale: {type: 'f', value: 2.0}, // depth bias multiplier on point radius

			uExtraScale: {type: 'f', value: 1},
			uExtraOffset: {type: 'f', value: 0},
			uExtraRange: {type: '2fv', value: [0, 1]},
			uExtraGammaBrightContr: {type: '3fv', value: [1, 0, 0]},

			uFilterReturnNumberRange: {type: 'fv', value: [0, 7]},
			uFilterNumberOfReturnsRange: {type: 'fv', value: [0, 7]},
			uFilterGPSTimeClipRange: {type: 'fv', value: [0, 7]},
			uFilterPointSourceIDClipRange: {type: 'fv', value: [0, 65535]},
			matcapTextureUniform: {type: 't', value: this.matcapTexture},
			backfaceCulling: {type: 'b', value: false},



		};


		//2dTexture to store lineDistance filter values, overriding uniforms capacity
		this.vectorTexture = [];


		this.classification = ClassificationScheme.DEFAULT;

		this.defaultAttributeValues.normal = [0, 0, 0];
		this.defaultAttributeValues.classification = [0, 0, 0];
		this.defaultAttributeValues.indices = [0, 0, 0, 0];

		this.vertexShader = Shaders['pointcloud.vs'];
		this.fragmentShader = Shaders['pointcloud.fs'];

		//this.vertexColors = false;


		/////////////////custom renderinf info



		//every custom visualization will have a custom uniform to commit data, either single values or arrays
		//for the selection clips, they can be set here and automatically added or
		this.customUniforms = {
			//  Added for custom rendering on aExtra attributes

			//used for distance rendering to a given point
			positionRef: {type: '3fv', value: [701414.3400000763, 3144096.5100004575, 234.61000000834466]},//distance rendering as 3d array
			rangeValues: {type: 'fv', value: [0, 10]},//min max values to apply distance rendering. Array

			//isonlines simulation
			isoValues: {type: 'fv', value: [2.0, 0.5, 0.1]},//iso surface values, master line value , secondary line value, line tolerance due point cloud characteristics
			isoColorA: {type: 'fv', value: [1.0, 0.1, 0.1]},//master line
			isoColorB: {type: 'fv', value: [0.1, 1.0, 0.1]},//secondary l


			//custom range visualziation for aExtra or even std attributes.
			visibleRange: {type: 'fv', value: [0.1, 0.9]},//a visible subset of the gradient to be displayed, i.e.  GRADIENT MIN [ ... ,visibleRange[0] ,...,visibleRange[1]   , ...] Gradient MAX value
			nonVisibleColorMin: {type: 'fv', value: [0.5, 0.5, 0.5]},//a color to be used for non visible points
			nonVisibleColorMax: {type: 'fv', value: [0.5, 0.5, 0.5]},//a color to be used for non visible points
			allVisible: {type: 'fv', value: [1.0, 1.0]},//a boolean to set if points above or below visibleRange are visible or not
			// minMaxRange: {type: 'fv', value: [0.0, 1.0]},//Custom Min mac
			//min max range

			//add filter defines

		}

		//copy them
		// for (let key in this.customUniforms) {
		// 	let uniform = this.customUniforms[key];
		// 	// this.shader.setUniform(key, uniform.type, uniform.value);
		// 	this.uniforms[key] = uniform;
		// }

		this.updateShaderSource();
	}

	//custom render function applicable to extra attributes
	// A custom render implies three steps
	// 1 set custom  defines for the shader
	// 2 provide functions to populate shader uniform values
	// 3 functions to commit the uniforms and values to the shader

	customRenderer = true;//an object



	//set custom renderer items to apend
	// setCustomRenderer(defines, uniforms, values) {
	// 	this.customDefines = defines;//set as constants , name values
	// 	this.customUniforms = uniforms;//variable name, type and values


	// }

	getCustomDefines() {
		let customDefines = [];

		for (let [key, value] of this.customDefines) {
			customDefines.push("#define " + key + " " + value);
		}

		return customDefines.join('\n');

	}

	//sets the custom uniforms for the shader as a keyvalue pair
	//i.e.  minMaxRange: {type: 'fv', value: [0.0, 1.0]},//Custom Min mac
	//this may not be rquired to be called as definitions already exist
	// setCustomUniforms(uniforms	= {}) {
	// 	this.customUniforms = uniforms;

	// }

	//allows to add a custom uniform per material but must be added to all objects, otherwise, set statically in customUniforms
	addCustomUniform(name, type, value) {
		this.customUniforms[name] = {type, value};
	}

	getCustomUniforms() {
		return this.customUniforms;
	}

	//this should come from somewhere else and stored as variable


	// //static list of defines
	// //they trigger most shader code and additional capabilities as on off switches
	// getExtraDefines() {
	// 	let extraDefines = [];

	// 	//extraDefines.push('#define distance_to_point 0');//renders based on distance to a given point position, requires the pointRef[x,y,z]  uniform
	// 	//extraDefines.push('#define num_ranges 0');//Isolines
	// 	//extraDefines.push('#define draw_isolines 1');//enables the function
	// 	extraDefines.push('#define custom_range 1');//custom rendering of extra attributes on custom range other than data range
	// 	// extraDefines.push('#define filter_pc 1');//eNABLES POINTCLOUD FILTERING FOR SELECTION


	// 	return extraDefines;;

	// }



	setDefine(key, value) {
		if (value !== undefined && value !== null) {
			if (this.defines.get(key) !== value) {
				this.defines.set(key, value);
				this.updateShaderSource();
			}
		} else {
			this.removeDefine(key);
		}
	}

	//populates the customDefine Map with key value pairs
	setCustomDefine(key, value) {
		if (value !== undefined && value !== null) {
			if (this.customDefines.get(key) !== value) {
				this.customDefines.set(key, value);
				if (this.uniforms && this.uniforms.uOpacity) {
					this.updateShaderSource();
				}
			}
		} else {
			this.removeCustomDefine(key);
		}
	}

	removeDefine(key) {
		this.defines.delete(key);
	}

	removeCustomDefine(key) {
		if (this.customDefines.delete(key) && this.uniforms && this.uniforms.uOpacity) {
			this.updateShaderSource();
		}
	}



	// //just added
	// setExtraDefine(key, value) {
	// 	if (value !== undefined && value !== null) {
	// 		if (this.extraDefines.get(key) !== value) {
	// 			this.extraDefines.set(key, value);
	// 			this.updateShaderSource();
	// 		}
	// 	} else {
	// 		this.removeExtraDefine(key);
	// 	}
	// }

	// removeExtraDefine(key) {
	// 	this.defines.delete(key);
	// }


	updateShaderSource() {
		let vs = Shaders['pointcloud.vs'];
		let fs = Shaders['pointcloud.fs'];
		let definesString = this.getDefines();


		//already added in getDEfines, removed for test
		if (this.customDefines) {//also a map

			definesString += "\n" + this.getCustomDefines();//get them dinamically  from map
		}

		// additional defines are set here
		// uniforms should be set as well somewhere else


		let vsVersionIndex = vs.indexOf('#version ');
		let fsVersionIndex = fs.indexOf('#version ');
		//vertex shaded defines set
		if (vsVersionIndex >= 0) {
			vs = vs.replace(/(#version .*)/, `$1\n${definesString}`);
		} else {
			vs = `${definesString}\n${vs}`;
		}
		//fragment shader defines set
		if (fsVersionIndex >= 0) {
			fs = fs.replace(/(#version .*)/, `$1\n${definesString}`);
		} else {
			fs = `${definesString}\n${fs}`;
		}

		this.vertexShader = vs;
		this.fragmentShader = fs;

		if (this.opacity === 1.0) {
			this.blending = NoBlending;
			this.transparent = false;
			this.depthTest = true;
			this.depthWrite = true;
			this.depthFunc = LessEqualDepth;
		} else if (this.opacity < 1.0 && !this.useEDL) {
			this.blending = AdditiveBlending;
			this.transparent = true;
			this.depthTest = false;
			this.depthWrite = true;
			this.depthFunc = AlwaysDepth;
		}

		if (this.weighted) {
			this.blending = AdditiveBlending;
			this.transparent = true;
			this.depthTest = true;
			this.depthWrite = false;
		}

		this.needsUpdate = true;
	}





	//set defines based on the current state
	getDefines() {
		let defines = [];

		if (this.pointSizeType === PointSizeType.FIXED) {
			defines.push('#define fixed_point_size');
		} else if (this.pointSizeType === PointSizeType.ATTENUATED) {
			defines.push('#define attenuated_point_size');
		} else if (this.pointSizeType === PointSizeType.ADAPTIVE) {
			defines.push('#define adaptive_point_size');
		}

		if (this.shape === PointShape.SQUARE) {
			defines.push('#define square_point_shape');
		} else if (this.shape === PointShape.CIRCLE) {
			defines.push('#define circle_point_shape');
		} else if (this.shape === PointShape.PARABOLOID) {
			defines.push('#define paraboloid_point_shape');
		}

		if (this._useEDL) {
			defines.push('#define use_edl');
		}

		if (this.activeAttributeName) {
			let attributeName = this.activeAttributeName.replace(
				/[^a-zA-Z0-9]/g,
				'_'
			);

			defines.push(`#define color_type_${attributeName}`);
		}

		if (this._treeType === TreeType.OCTREE) {
			defines.push('#define tree_type_octree');
		} else if (this._treeType === TreeType.KDTREE) {
			defines.push('#define tree_type_kdtree');
		}

		if (this.weighted) {
			defines.push('#define weighted_splats');
		}

		for (let [key, value] of this.defines) {
			defines.push(value);
		}




		return defines.join('\n');
	}

	//receive material info for profiles clipboxes,
	setClipProfileBoxes(clipProfileBoxes) {
		if (!clipProfileBoxes) {
			return;
		}

		let doUpdate =
			this.clipProfileBoxes.length !== clipProfileBoxes.length &&
			(clipProfileBoxes.length === 0 || this.clipProfileBoxes.length === 0);

		this.uniforms.clipProfileBoxCount.value = this.clipProfileBoxes.length;
		this.clipProfileBoxes = clipProfileBoxes;

		if (doUpdate) {
			this.updateShaderSource();
		}

		//why 16? MAtrix size 4x4
		this.uniforms.clipProfileBoxes.value = new Float32Array(
			this.clipProfileBoxes.length * 16
		);



		for (let i = 0;i < this.clipProfileBoxes.length;i++) {
			let box = clipProfileBoxes[i];

			this.uniforms.clipProfileBoxes.value.set(box.inverse.elements, 16 * i);
		}

		for (let i = 0;i < this.uniforms.clipProfileBoxes.value.length;i++) {
			if (Number.isNaN(this.uniforms.clipProfileBoxes.value[i])) {
				this.uniforms.clipProfileBoxes.value[i] = Infinity;
			}
		}
	}


	setClipBoxes(clipBoxes) {
		if (!clipBoxes) {
			return;
		}

		let doUpdate =
			this.clipBoxes.length !== clipBoxes.length &&
			(clipBoxes.length === 0 || this.clipBoxes.length === 0);

		this.uniforms.clipBoxCount.value = this.clipBoxes.length;
		this.clipBoxes = clipBoxes;

		if (doUpdate) {
			this.updateShaderSource();
		}

		//why 16? MAtrix size
		this.uniforms.clipBoxes.value = new Float32Array(
			this.clipBoxes.length * 16
		);



		for (let i = 0;i < this.clipBoxes.length;i++) {
			let box = clipBoxes[i];

			this.uniforms.clipBoxes.value.set(box.inverse.elements, 16 * i);
		}

		for (let i = 0;i < this.uniforms.clipBoxes.value.length;i++) {
			if (Number.isNaN(this.uniforms.clipBoxes.value[i])) {
				this.uniforms.clipBoxes.value[i] = Infinity;
			}
		}
	}

	setClipSpheres(clipSpheres) {
		if (!clipSpheres) {
			return;
		}
		// check for different size
		let doUpdate =
			this.clipSpheres.length !== clipSpheres.length &&
			(clipSpheres.length === 0 || this.clipSpheres.length === 0);

		this.uniforms.clipSphereCount.value = this.clipSpheres.length;//take older value and wait for the next one???
		this.clipSpheres = clipSpheres;

		if (doUpdate) {
			this.updateShaderSource();//only if it has changed size
		}

		//why 16? MAtrix size, as matrix is flattened, per sphere 16 entries are created
		this.uniforms.clipSpheres.value = new Float32Array(
			this.clipSpheres.length * 16
		);



		for (let i = 0;i < this.clipSpheres.length;i++) {
			let sphere = clipSpheres[i];

			this.uniforms.clipSpheres.value.set(sphere.inverse.elements, 16 * i);
		}

		for (let i = 0;i < this.uniforms.clipSpheres.value.length;i++) {
			if (Number.isNaN(this.uniforms.clipSpheres.value[i])) {
				this.uniforms.clipSpheres.value[i] = Infinity;
			}
		}
	}

	//tetrahedrals are explicitly  expressed per coordinates in the example so they are float array a tetrahedron requires 12 floats
	//webgl has limitations

	//we are receiving an array ot tet objects as tet, and for each 6 set of coordinates or an explicit version

	//is so hardcoded on the tetVolume, but is a TexBox
	setClipTetrahedralBox(clipTetrahedralBoxes, volumeBoxCounts = null) {
		if (!clipTetrahedralBoxes) {
			return;
		}
		// check for different size between iterations
		let doUpdate =
			this.clipTetrahedralBoxes.length !== clipTetrahedralBoxes.length &&
			(clipTetrahedralBoxes.length === 0 || this.clipTetrahedralBoxes.length === 0);

		//setting uniform count value per boxes, not per tetrahedron
		this.uniforms.clipTetrahedralBoxCount.value = clipTetrahedralBoxes.length;

		this.clipTetrahedralBoxes = clipTetrahedralBoxes;//just storing the reference to objects here, not in shader

		if (volumeBoxCounts && Array.isArray(volumeBoxCounts)) {
			const arr = new Int32Array(Math.max(16, volumeBoxCounts.length));
			for (let i = 0;i < volumeBoxCounts.length;i++) {
				arr[i] = volumeBoxCounts[i];
			}
			this.uniforms.clipTetVolumeBoxCounts.value = arr;
		} else if (!this.uniforms.clipTetVolumeBoxCounts || this.uniforms.clipTetVolumeBoxCounts.value.length === 0) {
			this.uniforms.clipTetVolumeBoxCounts = {type: 'iv', value: new Int32Array([clipTetrahedralBoxes.length])};
		} else {
			this.uniforms.clipTetVolumeBoxCounts.value[0] = clipTetrahedralBoxes.length;
		}

		if (doUpdate) {
			this.updateShaderSource();//only if it has changed size
		}

		// Each tetrahedral box is made of 6 tetrahedra, each with 4 vertices, each vertex with 3 coords (x,y,z) = 72 floats per box
		this.uniforms.clipTetrahedralBoxes.value = new Float32Array(this.clipTetrahedralBoxes.length * 72);

		// Setting uniform values per tetrahedron (72 floats per box)
		for (let i = 0;i < this.clipTetrahedralBoxes.length;i++) {
			let tetBox = clipTetrahedralBoxes[i];
			let volume = tetBox.tet || tetBox;
			if (volume && typeof volume.getCoordinatesArray === 'function') {
				this.uniforms.clipTetrahedralBoxes.value.set(volume.getCoordinatesArray(), 72 * i);
			}
		}

		//doing some cleanup if one is null
		for (let i = 0;i < this.uniforms.clipTetrahedralBoxes.value.length;i++) {
			if (Number.isNaN(this.uniforms.clipTetrahedralBoxes.value[i])) {
				this.uniforms.clipTetrahedralBoxes.value[i] = Infinity;
			}
		}
	}



	setPointClusters(pointClusters) {
		this.pointClusters = pointClusters;
	}

	setClipPolygons(clipPolygons, maxPolygonVertices) {
		if (!clipPolygons) {
			return;
		}

		let doUpdate = this.clipPolygons.length !== clipPolygons.length;
		this.clipPolygons = clipPolygons;

		if (doUpdate) {
			this.updateShaderSource();
		}
	}



	get lineDistanceMaxPointSize() {
		return this._lineDistanceMaxPointSize;
	}

	set lineDistanceMaxPointSize(value) {
		const v = Number.isFinite(value) && value > 0 ? value : 0;
		this._lineDistanceMaxPointSize = v;
		this.uniforms.uLineDistMaxPointSize.value = v;
	}

	//is a mixed filter but data is set differently
	//it also uses PointCloudRenderFilter
	setLineDistanceRenderers(lineDistanceFilters) {
		if (!lineDistanceFilters) {
			return;
		}

		const activeFilters = lineDistanceFilters.filter(f => f && f.visible !== false);

		const prevCount = this.lineDistanceFilters.length;
		const doUpdate = prevCount !== activeFilters.length;

		this.uniforms.uLineDistanceRenderersCount.value = activeFilters.length;//js data version of unifirms, HOW mANY
		this.lineDistanceFilters = activeFilters;

		// Pack all active filters into an RGBA32F DataTexture (power-of-2 width 2048):
		// per filter: numColors * [vec4(minD, maxD, 0, 0), vec4(r, g, b, 0)] + numVertices * [vec4(x, y, z, 0)]
		let totalTexels = 0;
		let floatChecksum = 0;
		const meta = [];

		for (let i = 0; i < activeFilters.length; i++) {
			const filter = activeFilters[i];
			const texelOffset = totalTexels;
			const fl = (filter.filterList && filter.filterList.length > 0) ? filter.filterList[0] : null;
			const operator = fl ? fl[0] : 0;
			const numVertices = fl ? fl[1] : 0;
			const numRanges = fl ? fl[3] : 0;
			meta.push(operator, numVertices, texelOffset, numRanges);
			totalTexels += numRanges * 2 + numVertices;

			const vals = filter.float_filter_values || [];
			for (let j = 0; j < vals.length; j++) {
				floatChecksum += vals[j] * (j + 1);
			}
		}

		const versions = activeFilters.map(f => f._dataVersion || 0).join(',');
		const dataKey = `${activeFilters.length}|${totalTexels}|${versions}|${meta.join(',')}|${floatChecksum}`;
		if (dataKey !== this._lineDistanceDataKey) {
			this._lineDistanceDataKey = dataKey;

			const width = 2048; // fixed power-of-2 for bit-shift shader indexing (& 2047, >> 11)
			const height = Math.max(1, Math.ceil(Math.max(1, totalTexels) / width));

			// Anchor corridor-local origin once in float64 so animating vertex 0 doesn't
			// shift every other line's relative coordinates; only re-anchor if filters are cleared
			// or vertices drift > 10 km from the anchored origin.
			if (activeFilters.length === 0) {
				this._lineDistanceOrigin = [0, 0, 0];
				this._lineDistanceOriginAnchored = false;
			} else {
				let firstX = null, firstY = null, firstZ = null;
				for (let i = 0; i < activeFilters.length; i++) {
					const filter = activeFilters[i];
					const vals = filter.float_filter_values || [];
					const fl = (filter.filterList && filter.filterList.length > 0) ? filter.filterList[0] : null;
					const numVertices = fl ? fl[1] : 0;
					const numColors = fl ? fl[3] : 0;
					const srcVStart = numColors * 5;
					if (numVertices > 0 && vals.length >= srcVStart + 3) {
						firstX = vals[srcVStart];
						firstY = vals[srcVStart + 1];
						firstZ = vals[srcVStart + 2];
						break;
					}
				}
				if (firstX !== null) {
					const dx = firstX - this._lineDistanceOrigin[0];
					const dy = firstY - this._lineDistanceOrigin[1];
					const dz = firstZ - this._lineDistanceOrigin[2];
					if (!this._lineDistanceOriginAnchored || (dx * dx + dy * dy + dz * dz) > 1e8) {
						this._lineDistanceOrigin = [firstX, firstY, firstZ];
						this._lineDistanceOriginAnchored = true;
					}
				}
			}
			const [originX, originY, originZ] = this._lineDistanceOrigin;

			// Reuse existing Float32Array in-place when dimensions match (zero per-frame heap allocation)
			const existingImg = this.lineDistanceFiltersTexture.image;
			const reuseBuffer = existingImg && existingImg.data &&
				existingImg.width === width && existingImg.height === height &&
				existingImg.data.length === width * height * 4;
			const texData = reuseBuffer ? existingImg.data : new Float32Array(width * height * 4);

			let t = 0; // texel index
			for (let i = 0; i < activeFilters.length; i++) {
				const filter = activeFilters[i];
				const vals = filter.float_filter_values || [];
				const fl = (filter.filterList && filter.filterList.length > 0) ? filter.filterList[0] : null;
				const numVertices = fl ? fl[1] : 0;
				const numColors = fl ? fl[3] : 0;

				// Interleaved range + color texels: 2 vec4 texels per range/color
				for (let c = 0; c < numColors; c++) {
					const rBase = t * 4;
					texData[rBase] = vals[c * 2] ?? 0;
					texData[rBase + 1] = vals[c * 2 + 1] ?? 0;
					texData[rBase + 2] = 0;
					texData[rBase + 3] = 0;
					t++;

					const cBase = t * 4;
					const srcC = numColors * 2 + c * 3;
					texData[cBase] = vals[srcC] ?? 0;
					texData[cBase + 1] = vals[srcC + 1] ?? 0;
					texData[cBase + 2] = vals[srcC + 2] ?? 0;
					texData[cBase + 3] = 0;
					t++;
				}

				// Vertex texels relative to corridor origin (subtracted in float64 before float32 cast)
				const srcVStart = numColors * 5;
				for (let v = 0; v < numVertices; v++) {
					const vBase = t * 4;
					const srcV = srcVStart + v * 3;
					texData[vBase] = (vals[srcV] ?? 0) - originX;
					texData[vBase + 1] = (vals[srcV + 1] ?? 0) - originY;
					texData[vBase + 2] = (vals[srcV + 2] ?? 0) - originZ;
					texData[vBase + 3] = 0;
					t++;
				}
			}

			if (!reuseBuffer) {
				this.lineDistanceFiltersTexture.image = {
					data: texData,
					width: width,
					height: height,
				};
			}
			// Mark only the populated rows dirty so WebGLTexture.update() uses partial texSubImage2D
			this.lineDistanceFiltersTexture._dirtyRowStart = 0;
			this.lineDistanceFiltersTexture._dirtyRowCount = Math.max(1, Math.ceil(Math.max(1, t) / width));
			this.lineDistanceFiltersTexture.needsUpdate = true;
			this.uniforms.uLineDistanceTexWidth.value = width;
		}

		if (doUpdate) { //this should be enough to trigger code
			this.setDefine("num_line_distance_filters", "#define num_line_distance_filters " + this.lineDistanceFilters.length);
			this.updateShaderSource();
		}
	}


	//always set define variables before updating the shader code, but can be set here
	//here filters set as both spatial an logical filters
	//filters are encoded as integer values
	//ALL THE DEFINE AND UNOFORM LOGIC IS HANDLED HERE BY THE ATTRIBUTE SETTING.

	setMixedFilters(filters) {
		if (filters === undefined || filters === null) {
			return;//do nothing
		}
		this.mixedFilters = filters;//sets the array

		// Compute a lightweight signature to skip redundant flattening & allocations on steady frames
		let keyParts = String(filters.length);
		for (let i = 0; i < filters.length; i++) {
			const f = filters[i];
			const flLen = f.filterList ? f.filterList.length : 0;
			const fl0 = (flLen > 0 && f.filterList[0]) ? f.filterList[0][1] : 0;
			const fl3 = (flLen > 0 && f.filterList[0]) ? f.filterList[0][3] : 0;
			const ivLen = f.integer_filter_values ? f.integer_filter_values.length : 0;
			const fvLen = f.float_filter_values ? f.float_filter_values.length : 0;
			keyParts += `|${f.intType},${f._dataVersion || 0},${flLen},${fl0},${fl3},${ivLen},${fvLen}`;
		}

		if (keyParts === this._mixedFiltersKey && this._flattenedLogicalFilters !== null) {
			return;
		}
		this._mixedFiltersKey = keyParts;

		//filters are flattened once and cached for PotreeRenderer.renderOctree()
		let logicalFilters = this.mixedFilters.filter((filter) => (filter.intType == FilterIntType.LOGICAL));//in case of attribute index, [x,y,z] = [-1,-2,-3]
		let pcfilterlist = new PointCloudFilterList()
		logicalFilters.forEach((filter) => {pcfilterlist.addFilter(filter)});
		let flat = pcfilterlist.flatten();
		this._flattenedLogicalFilters = flat;

		this.filterPackedAttributes = flat.attributeList;//this is for potreeRenderer to pack extra attributes except for position, which is already there

		const numLogical = Math.floor(flat.filterList.length / 5);
		const mixedDef = "#define mixed_filters " + this.mixedFilters.length;
		const logicalDef = "#define num_logical_filters " + numLogical;
		const intValDef = "#define num_int_values " + flat.integer_filter_values.length;
		const floatValDef = "#define num_float_values " + flat.float_filter_values.length;

		let doUpdate =
			this.defines.get("mixed_filters") !== mixedDef ||
			this.defines.get("num_logical_filters") !== logicalDef ||
			this.defines.get("num_int_values") !== intValDef ||
			this.defines.get("num_float_values") !== floatValDef;

		if (doUpdate) {
			this.filterPackedAttributesUpdated = true;

			this.setDefine("mixed_filters", mixedDef);//enable disable mixed filters
			this.setDefine("num_logical_filters", logicalDef);//logical filter arrays
			this.setDefine("num_int_values", intValDef);//required for integer value lists
			this.setDefine("num_float_values", floatValDef);//required for float value lists. More common
			this.setDefine("visible_classes", "#define visible_classes " + Object.keys(viewer.classifications).filter(k => k !== 'DEFAULT').length);//classes and its visibility are always committed
		}

	}


	//stored in filterAttributes , the packed name is only used in the shader and potreeRenderer
	//not in use
	setFilterPackedAttributes(attributeNames) {
		if (attributeNames === undefined || attributeNames === null) {
			this.filterPackedAttributes = [];//reset the array
			this.setCustomDefine("num_filter_packed_attributes", 0);//set the define for filtering, 0 non
			return;//do nothing
		}


		//let prevMixedFilterSize = this.mixedFilters.length
		this.filterPackedAttributes = attributeNames;//sets the array



		// let doUpdate = this.filterPackedAttributes.length > 0;
		// if (doUpdate) {

		// 	this.setCustomDefine("num_filter_packed_attributes", this.filterPackedAttributes.length);//set the define for filtering, 0 non

		// }

	}



	get gradient() {
		return this._gradient;
	}

	set gradient(value) {
		if (this._gradient !== value) {
			this._gradient = value;
			this.gradientTexture = PointCloudMaterial.generateGradientTexture(
				this._gradient
			);
			this.uniforms.gradient.value = this.gradientTexture;
		}
	}

	set gradientName(value) {
		this._gradientName = value;
	}

	get gradientName() {
		return this._gradientName;
	}

	get matcap() {
		return this._matcap;
	}

	set matcap(value) {
		if (this._matcap !== value) {
			this._matcap = value;
			this.matcapTexture = Potree.PointCloudMaterial.generateMatcapTexture(
				this._matcap
			);
			this.uniforms.matcapTextureUniform.value = this.matcapTexture;
		}
	}
	get useOrthographicCamera() {
		return this.uniforms.useOrthographicCamera.value;
	}

	set useOrthographicCamera(value) {
		if (this.uniforms.useOrthographicCamera.value !== value) {
			this.uniforms.useOrthographicCamera.value = value;
		}
	}
	get backfaceCulling() {
		return this.uniforms.backfaceCulling.value;
	}

	set backfaceCulling(value) {
		if (this.uniforms.backfaceCulling.value !== value) {
			this.uniforms.backfaceCulling.value = value;
			this.dispatchEvent({type: 'backface_changed', target: this});
		}
	}

	recomputeClassification() {
		const classification = this.classification;
		const data = this.classificationTexture.image.data;

		let width = 256;
		const black = [1, 1, 1, 1];

		let valuesChanged = false;

		for (let i = 0;i < width;i++) {
			let color;
			let visible = true;

			if (classification[i]) {
				color = classification[i].color;
				visible = classification[i].visible;
			} else if (classification[i % 32]) {
				color = classification[i % 32].color;
				visible = classification[i % 32].visible;
			} else if (classification.DEFAULT) {
				color = classification.DEFAULT.color;
				visible = classification.DEFAULT.visible;
			} else {
				color = black;
			}

			const r = parseInt(255 * color[0]);
			const g = parseInt(255 * color[1]);
			const b = parseInt(255 * color[2]);
			const a = visible ? parseInt(255 * color[3]) : 0;

			if (data[4 * i + 0] !== r) {
				data[4 * i + 0] = r;
				valuesChanged = true;
			}

			if (data[4 * i + 1] !== g) {
				data[4 * i + 1] = g;
				valuesChanged = true;
			}

			if (data[4 * i + 2] !== b) {
				data[4 * i + 2] = b;
				valuesChanged = true;
			}

			if (data[4 * i + 3] !== a) {
				data[4 * i + 3] = a;
				valuesChanged = true;
			}
		}

		if (valuesChanged) {
			this.classificationTexture.needsUpdate = true;

			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	get spacing() {
		return this.uniforms.spacing.value;
	}

	set spacing(value) {
		if (this.uniforms.spacing.value !== value) {
			this.uniforms.spacing.value = value;
		}
	}

	get useClipBox() {
		return this._useClipBox;
	}

	set useClipBox(value) {
		if (this._useClipBox !== value) {
			this._useClipBox = value;
			this.updateShaderSource();
		}
	}

	get clipTask() {
		return this.uniforms.clipTask.value;
	}

	set clipTask(mode) {
		this.uniforms.clipTask.value = mode;
	}

	get elevationGradientRepat() {
		return this.uniforms.elevationGradientRepat.value;
	}

	set elevationGradientRepat(mode) {
		this.uniforms.elevationGradientRepat.value = mode;
	}

	get clipMethod() {
		return this.uniforms.clipMethod.value;
	}

	set clipMethod(mode) {
		this.uniforms.clipMethod.value = mode;
	}

	get weighted() {
		return this._weighted;
	}

	set weighted(value) {
		if (this._weighted !== value) {
			this._weighted = value;
			this.updateShaderSource();
		}
	}

	get fov() {
		return this.uniforms.fov.value;
	}

	set fov(value) {
		if (this.uniforms.fov.value !== value) {
			this.uniforms.fov.value = value;
			// this.updateShaderSource();
		}
	}

	get screenWidth() {
		return this.uniforms.screenWidth.value;
	}

	set screenWidth(value) {
		if (this.uniforms.screenWidth.value !== value) {
			this.uniforms.screenWidth.value = value;
			// this.updateShaderSource();
		}
	}

	get screenHeight() {
		return this.uniforms.screenHeight.value;
	}

	set screenHeight(value) {
		if (this.uniforms.screenHeight.value !== value) {
			this.uniforms.screenHeight.value = value;
			// this.updateShaderSource();
		}
	}

	get near() {
		return this.uniforms.near.value;
	}

	set near(value) {
		if (this.uniforms.near.value !== value) {
			this.uniforms.near.value = value;
		}
	}

	get far() {
		return this.uniforms.far.value;
	}

	set far(value) {
		if (this.uniforms.far.value !== value) {
			this.uniforms.far.value = value;
		}
	}

	get opacity() {
		return this.uniforms.uOpacity.value;
	}

	set opacity(value) {
		if (this.uniforms && this.uniforms.uOpacity) {
			if (this.uniforms.uOpacity.value !== value) {
				this.uniforms.uOpacity.value = value;
				this.updateShaderSource();
				this.dispatchEvent({
					type: 'opacity_changed',
					target: this,
				});
				this.dispatchEvent({
					type: 'material_property_changed',
					target: this,
				});
			}
		}
	}

	get activeAttributeName() {
		return this._activeAttributeName;
	}

	set activeAttributeName(value) {
		if (this._activeAttributeName !== value) {
			this._activeAttributeName = value;

			this.updateShaderSource();
			this.dispatchEvent({
				type: 'active_attribute_changed',
				target: this,
			});

			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	get pointSizeType() {
		return this._pointSizeType;
	}

	set pointSizeType(value) {
		if (this._pointSizeType !== value) {
			this._pointSizeType = value;
			this.updateShaderSource();
			this.dispatchEvent({
				type: 'point_size_type_changed',
				target: this,
			});
			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	get useEDL() {
		return this._useEDL;
	}

	set useEDL(value) {
		if (this._useEDL !== value) {
			this._useEDL = value;
			this.updateShaderSource();
		}
	}

	get color() {
		return this.uniforms.uColor.value;
	}

	set color(value) {
		if (!this.uniforms.uColor.value.equals(value)) {
			this.uniforms.uColor.value.copy(value);

			this.dispatchEvent({
				type: 'color_changed',
				target: this,
			});
			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	get shape() {
		return this._shape;
	}

	set shape(value) {
		if (this._shape !== value) {
			this._shape = value;
			this.updateShaderSource();
			this.dispatchEvent({type: 'point_shape_changed', target: this});
			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	get treeType() {
		return this._treeType;
	}

	set treeType(value) {
		if (this._treeType !== value) {
			this._treeType = value;
			this.updateShaderSource();
		}
	}

	get bbSize() {
		return this.uniforms.bbSize.value;
	}

	set bbSize(value) {
		this.uniforms.bbSize.value = value;
	}

	get size() {
		return this.uniforms.size.value;
	}

	set size(value) {
		if (this.uniforms.size.value !== value) {
			this.uniforms.size.value = value;

			this.dispatchEvent({
				type: 'point_size_changed',
				target: this,
			});
			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	get minSize() {
		return this.uniforms.minSize.value;
	}

	set minSize(value) {
		if (this.uniforms.minSize.value !== value) {
			this.uniforms.minSize.value = value;

			this.dispatchEvent({
				type: 'point_size_changed',
				target: this,
			});
			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	get elevationRange() {
		return this.uniforms.elevationRange.value;
	}

	set elevationRange(value) {
		let changed =
			this.uniforms.elevationRange.value[0] !== value[0] ||
			this.uniforms.elevationRange.value[1] !== value[1];

		if (changed) {
			this.uniforms.elevationRange.value = value;

			this._defaultElevationRangeChanged = true;

			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	get heightMin() {
		return this.uniforms.elevationRange.value[0];
	}

	set heightMin(value) {
		this.elevationRange = [value, this.elevationRange[1]];
	}

	get initialHeightMin() {
		return this._initialHeightMin;
	}

	set initialHeightMin(value) {
		this._initialHeightMin = value;
	}

	get heightMax() {
		return this.uniforms.elevationRange.value[1];
	}

	set heightMax(value) {
		this.elevationRange = [this.elevationRange[0], value];
	}

	get initialHeightMax() {
		return this._initialHeightMax;
	}

	set initialHeightMax(value) {
		this._initialHeightMax = value;
	}

	get transition() {
		return this.uniforms.transition.value;
	}

	set transition(value) {
		this.uniforms.transition.value = value;
	}

	get intensityMin() {
		return this.uniforms.intensityRange.value[0];
	}

	set intensityMin(value) {
		this.intensityRange = [value, this.intensityRange[1]];
	}

	get initialIntensityMin() {
		return this._initialIntensityMin;
	}

	set initialIntensityMin(value) {
		this._initialIntensityMin = value;
	}

	get intensityMax() {
		return this.uniforms.intensityRange.value[1];
	}

	set intensityMax(value) {
		this.intensityRange = [this.intensityRange[0], value];
	}

	get initialIntensityMax() {
		return this._initialIntensityMax;
	}

	set initialIntensityMax(value) {
		this._initialIntensityMax = value;
	}

	get intensityRange() {
		return this.uniforms.intensityRange.value;
	}

	set intensityRange(value) {
		if (!(value instanceof Array && value.length === 2)) {
			return;
		}

		if (
			value[0] === this.uniforms.intensityRange.value[0] &&
			value[1] === this.uniforms.intensityRange.value[1]
		) {
			return;
		}

		this.uniforms.intensityRange.value = value;

		if (!this._defaultIntensityRangeChanged) {
			this._initialIntensityMin = value[0];
			this._initialIntensityMax = value[1];
		}
		this._defaultIntensityRangeChanged = true;

		this.dispatchEvent({
			type: 'material_property_changed',
			target: this,
		});
	}

	////////////////////////////////////////////////
	get visibleRange() {
		return this.customUniforms.visibleRange.value;
	}

	set visibleRange(value) {
		if (!(value instanceof Array && value.length === 2)) {
			return;
		}

		if (
			value[0] === this.customUniforms.visibleRange.value[0] &&
			value[1] === this.customUniforms.visibleRange.value[1]
		) {
			return;//do nothing
		}
		//otherwise replace them
		this.customUniforms.visibleRange.value = value;

		// if (!this._defaultVisibleRangeChanged) {
		// 	this._initialVisibleMin = value[0];
		// 	this._initialVisibleMax = value[1];
		// }
		// this._defaultVisibleRangeChanged = true;

		this.dispatchEvent({
			type: 'material_property_changed',
			target: this,
		});
	}

	get allVisible() {
		return this.customUniforms.allVisible.value;
	}

	set allVisible(value) {
		if (!(value instanceof Array && value.length === 2)) {
			return;
		}

		if (
			value[0] === this.customUniforms.allVisible.value[0] &&
			value[1] === this.customUniforms.allVisible.value[1]
		) {
			return;//do nothing
		}
		//otherwise replace them
		this.customUniforms.allVisible.value = value;

		// if (!this._defaultVisibleRangeChanged) {
		// 	this._initialVisibleMin = value[0];
		// 	this._initialVisibleMax = value[1];
		// }
		// this._defaultVisibleRangeChanged = true;

		this.dispatchEvent({
			type: 'material_property_changed',
			target: this,
		});
	}

	get nonVisibleColorMax() {
		return this.customUniforms.nonVisibleColorMax.value;
	}

	set nonVisibleColorMax(value) {
		this.customUniforms.nonVisibleColorMax.value = value;
	}

	get nonVisibleColorMin() {
		return this.customUniforms.nonVisibleColorMin.value;
	}

	set nonVisibleColorMin(value) {
		//add checkups on color
		this.customUniforms.nonVisibleColorMin.value = value;
	}


	///////////////////////////////////////////////



	get intensityGamma() {
		return this.uniforms.intensity_gbc.value[0];
	}

	set intensityGamma(value) {
		if (this.uniforms.intensity_gbc.value[0] !== value) {
			this.uniforms.intensity_gbc.value[0] = value;
			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	get intensityContrast() {
		return this.uniforms.intensity_gbc.value[2];
	}

	set intensityContrast(value) {
		if (this.uniforms.intensity_gbc.value[2] !== value) {
			this.uniforms.intensity_gbc.value[2] = value;
			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	get intensityBrightness() {
		return this.uniforms.intensity_gbc.value[1];
	}

	set intensityBrightness(value) {
		if (this.uniforms.intensity_gbc.value[1] !== value) {
			this.uniforms.intensity_gbc.value[1] = value;
			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	get rgbGamma() {
		return this.uniforms.uRGB_gbc.value[0];
	}

	set rgbGamma(value) {
		if (this.uniforms.uRGB_gbc.value[0] !== value) {
			this.uniforms.uRGB_gbc.value[0] = value;
			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	get rgbContrast() {
		return this.uniforms.uRGB_gbc.value[2];
	}

	set rgbContrast(value) {
		if (this.uniforms.uRGB_gbc.value[2] !== value) {
			this.uniforms.uRGB_gbc.value[2] = value;
			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	get rgbBrightness() {
		return this.uniforms.uRGB_gbc.value[1];
	}

	set rgbBrightness(value) {
		if (this.uniforms.uRGB_gbc.value[1] !== value) {
			this.uniforms.uRGB_gbc.value[1] = value;
			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	get extraGamma() {
		return this.uniforms.uExtraGammaBrightContr.value[0];
	}

	set extraGamma(value) {
		if (this.uniforms.uExtraGammaBrightContr.value[0] !== value) {
			this.uniforms.uExtraGammaBrightContr.value[0] = value;
			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	get extraBrightness() {
		return this.uniforms.uExtraGammaBrightContr.value[1];
	}

	set extraBrightness(value) {
		if (this.uniforms.uExtraGammaBrightContr.value[1] !== value) {
			this.uniforms.uExtraGammaBrightContr.value[1] = value;
			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	get extraContrast() {
		return this.uniforms.uExtraGammaBrightContr.value[2];
	}

	set extraContrast(value) {
		if (this.uniforms.uExtraGammaBrightContr.value[2] !== value) {
			this.uniforms.uExtraGammaBrightContr.value[2] = value;
			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	getRange(attributeName) {
		return this.ranges.get(attributeName);
	}

	setRange(attributeName, newRange) {
		let rangeChanged = false;

		let oldRange = this.ranges.get(attributeName);

		if (oldRange != null && newRange != null) {
			rangeChanged =
				oldRange[0] !== newRange[0] || oldRange[1] !== newRange[1];
		} else {
			rangeChanged = true;
		}

		this.ranges.set(attributeName, newRange);

		if (rangeChanged) {
			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}
	//instead of checking attribute ranges, an additional range is established and used as consecuence
	get extraRange() {
		return this.uniforms.uExtraRange.value;
	}

	set extraRange(value) {
		if (!(value instanceof Array && value.length === 2)) {
			return;
		}

		if (
			value[0] === this.uniforms.uExtraRange.value[0] &&
			value[1] === this.uniforms.uExtraRange.value[1]
		) {
			return;
		}

		this.uniforms.uExtraRange.value = value;

		this._defaultExtraRangeChanged = true;

		this.dispatchEvent({
			type: 'material_property_changed',
			target: this,
		});
	}

	get weightRGB() {
		return this.uniforms.wRGB.value;
	}

	set weightRGB(value) {
		if (this.uniforms.wRGB.value !== value) {
			this.uniforms.wRGB.value = value;
			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	get weightIntensity() {
		return this.uniforms.wIntensity.value;
	}

	set weightIntensity(value) {
		if (this.uniforms.wIntensity.value !== value) {
			this.uniforms.wIntensity.value = value;
			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	get weightElevation() {
		return this.uniforms.wElevation.value;
	}

	set weightElevation(value) {
		if (this.uniforms.wElevation.value !== value) {
			this.uniforms.wElevation.value = value;
			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	get weightClassification() {
		return this.uniforms.wClassification.value;
	}

	set weightClassification(value) {
		if (this.uniforms.wClassification.value !== value) {
			this.uniforms.wClassification.value = value;
			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	get weightReturnNumber() {
		return this.uniforms.wReturnNumber.value;
	}

	set weightReturnNumber(value) {
		if (this.uniforms.wReturnNumber.value !== value) {
			this.uniforms.wReturnNumber.value = value;
			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	get weightSourceID() {
		return this.uniforms.wSourceID.value;
	}

	set weightSourceID(value) {
		if (this.uniforms.wSourceID.value !== value) {
			this.uniforms.wSourceID.value = value;
			this.dispatchEvent({
				type: 'material_property_changed',
				target: this,
			});
		}
	}

	static generateGradientTexture(gradient) {
		let size = 64;

		// create canvas
		let canvas = document.createElement('canvas');
		canvas.width = size;
		canvas.height = size;

		// get context
		let context = canvas.getContext('2d');

		// draw gradient
		context.rect(0, 0, size, size);
		let ctxGradient = context.createLinearGradient(0, 0, size, size);

		for (let i = 0;i < gradient.length;i++) {
			let step = gradient[i];

			ctxGradient.addColorStop(step[0], '#' + step[1].getHexString());
		}

		context.fillStyle = ctxGradient;
		context.fill();

		//let texture = new Texture(canvas);
		let texture = new CanvasTexture(canvas);
		texture.needsUpdate = true;

		texture.minFilter = LinearFilter;
		texture.wrap = RepeatWrapping;
		texture.repeat = 2;
		// textureImage = texture.image;

		return texture;
	}

	static generateMatcapTexture(matcap) {
		// var url = new URL(Potree.resourcePath + '/textures/matcap/' + matcap).href;

		var url = '/textures/matcap/' + matcap;
		let texture = new TextureLoader().load(url);
		texture.magFilter = texture.minFilter = LinearFilter;
		texture.needsUpdate = true;
		// PotreeConverter_1.6_2018_07_29_windows_x64\PotreeConverter.exe autzen_xyzrgbXYZ_ascii.xyz -f xyzrgbXYZ -a RGB NORMAL -o autzen_xyzrgbXYZ_ascii_a -p index --overwrite
		// Switch matcap texture on the fly : viewer.scene.pointclouds[0].material.matcap = 'matcap1.jpg';
		// For non power of 2, use LinearFilter and dont generate mipmaps, For power of 2, use NearestFilter and generate mipmaps : matcap2.jpg 1 2 8 11 12 13
		return texture;
	}

	disableEvents() {
		if (this._hiddenListeners === undefined) {
			this._hiddenListeners = this._listeners;
			this._listeners = {};
		}
	}

	enableEvents() {
		this._listeners = this._hiddenListeners;
		this._hiddenListeners = undefined;
	}

	// copyFrom(from){

	// 	var a = 10;

	// 	for(let name of Object.keys(this.uniforms)){
	// 		this.uniforms[name].value = from.uniforms[name].value;
	// 	}
	// }

	// copy(from){
	// 	this.copyFrom(from);
	// }
}
