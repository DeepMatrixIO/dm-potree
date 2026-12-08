import {DirectionalLight, AmbientLight, PlaneGeometry, Box3, Camera, LinearFilter, Mesh, MeshBasicMaterial, NearestFilter, Object3D, OrthographicCamera, PerspectiveCamera, Ray, Scene, Vector3} from 'three';
import {Annotation} from "../Annotation.js";
import {CameraMode} from "../defines.js";
import {EventDispatcher} from "../EventDispatcher.js";
import {Utils} from "../utils.js";
import {PointCloudFilter, PointCloudRenderFilter} from "../utils/Filter.js";
import {FilterIntType, FilterOperationType, FilterConstListType, FilterRenderOperationType} from "../utils/FilterConsts.js";
import {PolygonClipVolume} from "../utils/PolygonClipVolume.js";
import {BoxVolume, SphereVolume} from "../utils/Volume.js";
import {LineBoxVolume} from "../utils/LineVolume.js";
import {TetrahedralBoxVolume, TetrahedralVolume} from "../utils/TetrahedralBoxVolume.js";
import {TetrahedralLineVolume} from "../utils/TetrahedralLineVolume.js";
import {View} from "./View.js";

export class PScene extends EventDispatcher {

	constructor() {
		super();

		this.annotations = new Annotation();

		this.scene = new Scene();
		this.sceneBG = new Scene();
		this.scenePointCloud = new Scene();

		this.cameraP = new PerspectiveCamera(this.fov, 1, 0.1, 1000 * 1000);
		this.cameraO = new OrthographicCamera(-1, 1, 1, -1, 0.1, 1000 * 1000);
		this.cameraVR = new PerspectiveCamera();
		this.cameraBG = new Camera();
		this.cameraScreenSpace = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
		this.cameraMode = CameraMode.PERSPECTIVE;
		this.overrideCamera = null;
		this.pointclouds = [];

		this.measurements = [];
		this.profiles = [];
		this.volumes = [];
		this.polygonClipVolumes = [];
		this.lineDistanceColorVolumes = [];//reference geometries for color distance rendering. See addSTaticLineDistanceColorFilter()

		///////////////////////////
		// this.mixedVolumes = []; //added to keep the insertion order of all volumes, including polygon clip volumes and other mixed volumes.
		this.filters = []; //add filters
		this.mixedFilters = []; //mixed volumes and add filters
		//
		// this.integerFilterValues = []; //added to keep the insertion order of all volumes, including polygon clip volumes and other mixed volumes.
		// this.floatFilterValues = []; //added to keep the insertion order of all volumes, including polygon clip volumes and other mixed volumes.
		// //attributes are still missing
		// this.attributeFilterList=["classification"];
		///////////////////////////

		//each volume
		//this is  donde to override rendering order of polygon clip volumes, which are added to the scene after the pointclouds and volumes.

		this.cameraAnimations = [];
		this.orientedImages = [];
		this.images360 = [];
		this.geopackages = [];

		this.fpControls = null;
		this.orbitControls = null;
		this.earthControls = null;
		this.geoControls = null;
		this.deviceControls = null;
		this.inputHandler = null;

		this.view = new View();

		this.directionalLight = null;

		this.initializePointClusters();//not in original code

		this.initialize();


	}

	//Added to support point clusters.
	initializePointClusters() {
		this.pointClusters = [];
		/**
				this.addPointCluster = function (pointCluster) {
					//this.viewer.scene.addPointCluster = function (pointCluster) {
					this.pointClusters.push(pointCluster);
					;
				}
				 */
		this.addPointCluster = function (pointCluster) {
			//this.viewer.scene.removePointCluster = function (pointCluster) {
			this.pointClusters = this.pointClusters.filter((cluster) => cluster !== pointCluster);
			this.pointClusters.push(pointCluster);
		}
	}

	estimateHeightAt(position) {
		let height = null;
		let fromSpacing = Infinity;

		for (let pointcloud of this.pointclouds) {
			if (pointcloud.root.geometryNode === undefined) {
				continue;
			}

			let pHeight = null;
			let pFromSpacing = Infinity;

			let lpos = position.clone().sub(pointcloud.position);
			lpos.z = 0;
			let ray = new Ray(lpos, new Vector3(0, 0, 1));

			let stack = [pointcloud.root];
			while (stack.length > 0) {
				let node = stack.pop();
				let box = node.getBoundingBox();

				let inside = ray.intersectBox(box);

				if (!inside) {
					continue;
				}

				let h = node.geometryNode.mean.z +
					pointcloud.position.z +
					node.geometryNode.boundingBox.min.z;

				if (node.geometryNode.spacing <= pFromSpacing) {
					pHeight = h;
					pFromSpacing = node.geometryNode.spacing;
				}

				for (let index of Object.keys(node.children)) {
					let child = node.children[index];
					if (child.geometryNode) {
						stack.push(node.children[index]);
					}
				}
			}

			if (height === null || pFromSpacing < fromSpacing) {
				height = pHeight;
				fromSpacing = pFromSpacing;
			}
		}

		return height;
	}

	getBoundingBox(pointclouds = this.pointclouds) {
		let box = new Box3();

		this.scenePointCloud.updateMatrixWorld(true);
		this.referenceFrame.updateMatrixWorld(true);

		for (let pointcloud of pointclouds) {
			pointcloud.updateMatrixWorld(true);

			let pointcloudBox = pointcloud.pcoGeometry.tightBoundingBox ? pointcloud.pcoGeometry.tightBoundingBox : pointcloud.boundingBox;
			let boxWorld = Utils.computeTransformedBoundingBox(pointcloudBox, pointcloud.matrixWorld);
			box.union(boxWorld);
		}

		return box;
	}

	addPointCloud(pointcloud) {
		this.pointclouds.push(pointcloud);
		this.scenePointCloud.add(pointcloud);

		this.dispatchEvent({
			type: 'pointcloud_added',
			pointcloud: pointcloud
		});
	}

	// removePointCluster
	removePointCluster(pointCluster) {
		const index = this.pointClusters.indexOf(pointCluster);
		if (index > -1) {
			this.pointClusters.splice(index, 1);
		}
	}

	addVolume(volume) {
		// this.mixedVolumes.push(volume);//order is kept in this array

		this.volumes.push(volume);
		this.addFilter(volume);//add volume as a filter
		this.dispatchEvent({
			'type': 'volume_added',
			'scene': this,
			'volume': volume
		});
	}

	addFilter(filter) {//filter i set of objects containing all items, making easier to manage items
		//to avoid issues, is just a JSON definition
		//this.filters.push(filter);//order is kept in this array
		this.mixedFilters.push(filter);//order is kept in this array
		// this.volumes.push(volume);
		this.dispatchEvent({
			'type': 'filter_added',
			'scene': this,
			'filter': filter
		});
	}

	loadJSONFilter(jsonFilter) {//filter i set of objects containing all items, making easier to manage items
		//to avoid issues, is just a JSON definition
		let filter;
		if (jsonFilter.intType === FilterIntType.BOXVOLUME) {
			filter = BoxVolume.fromJSON(jsonFilter);
			this.addVolume(filter);
			this.addFilter(filter);
		}
		if (jsonFilter.intType === FilterIntType.POLYGON) {//OK
			filter = PolygonClipVolume.fromJSON(jsonFilter);
			this.addVolume(filter);
			this.addFilter(filter);
		}

		//add LineBoxVolume support
		if (jsonFilter.intType === FilterIntType.LINEBOXVOLUME) {
			filter = LineBoxVolume.fromJSON(jsonFilter);
			this.addVolume(filter);
			this.addFilter(filter);
		}

		if (jsonFilter.intType === FilterIntType.TETBOXVOLUME) {
			if (jsonFilter.points && jsonFilter.points.length > 0) {
				filter = TetrahedralLineVolume.fromJSON(jsonFilter);
			} else {
				filter = TetrahedralBoxVolume.fromJSON(jsonFilter);
			}
			this.addVolume(filter);
			this.addFilter(filter);
		}

		if (jsonFilter.intType === FilterIntType.LOGICAL) {
			filter = PointCloudFilter.fromJSON(jsonFilter);
		}



		// this.filters.push(filter);//order is kept in this array
		this.mixedFilters.push(filter);//order is kept in this array
		// this.volumes.push(volume);
		this.dispatchEvent({
			'type': 'filter_added',
			'scene': this,
			'filter': filter
		});
	}


	/** Given a list of numeric classesin classification attribute a static filter is created to select only those classes */
	addStaticFilterSelectClasses(inClasses) {
		if (inClasses.length == 0) return;
		let operator = FilterOperationType.IN;
		let attributeIndex = 0; //use the first item in the attribute list
		let integerList = [];//unused
		let optIndex1 = 0;//start index from array
		let optIndex2 = inClasses.length;//inClasses
		let listType = 1;//float
		let attributeList = ['classification'];
		let floatList = inClasses;


		let filter = new PointCloudFilter(
			operator, attributeIndex, optIndex1, optIndex2, listType,
			attributeList,
			integerList,
			floatList

		);

		//to avoid issues, is just a JSON definition
		//this.filters.push(filter);//order is kept in this array
		this.addFilter(filter);//order is kept in this array
		// this.volumes.push(volume);
		this.dispatchEvent({
			'type': 'filter_added',
			'scene': this,
			'filter': filter
		});
		return filter;
	}

	/**
	 * Creates a static logical filter selecting only points whose classification equals classValue.
	 * @param {number} classValue ASPRS classification value (e.g. 5 = High Vegetation)
	 * @returns {PointCloudFilter}
	 */
	addStaticFilterSelectClass(classValue) {
		let filter = PointCloudFilter.selectClassificationEquals(classValue);
		this.mixedFilters.push(filter);
		this.dispatchEvent({
			'type': 'filter_added',
			'scene': this,
			'filter': filter
		});
		return filter;
	}



	addStaticFilter(operator, attributeIndex, optIndex1, optIndex2, listType, attributeList, integerList, floatList) {//filter i set of objects containing all items, making easier to manage items

		let filter = new PointCloudFilter(
			operator, attributeIndex, optIndex1, optIndex2, listType,
			attributeList,
			integerList,
			floatList

		);

		//to avoid issues, is just a JSON definition
		//this.filters.push(filter);//order is kept in this array
		this.addFilter(filter);//order is kept in this array
		// this.volumes.push(volume);
		this.dispatchEvent({
			'type': 'filter_added',
			'scene': this,
			'filter': filter
		});
		return filter;
	}


	//color filters are also tied to classification in potree cotext.
	//colors are stored into the floatList as r,g,b
	//by default index 1, index2 are set to zero, meaning
	//index 1, from the attribute list, where to start, but it is always 0 and ignored. Free to store info
	// index 2 , from the compare value, no real comparison exists, so it is also set to 0 and ignored. Is free to store info
	//  index 3  Index of the compare value or attribute value. Not set here and free to use
	//index4 . end value, but not in use, so set to -1


	addStaticFilterColor(r, g, b, classification_value = 0) {//filter i set of objects containing all items, making easier to manage items

		let filter = new PointCloudFilter(
			FilterOperationType.COLORIZE,//operator value
			classification_value, //attribute index, not used as color is no attribute here. Set to 0. Can be used to store classification
			0, //optional second attribute index or value index, not used. Set to 0
			-1, //
			1,//float array is used
			[],//attribute list
			[],//integer list not used
			[r, g, b]//float list with color values

		);

		//to avoid issues, is just a JSON definition
		//this.filters.push(filter);//order is kept in this array
		this.mixedFilters.push(filter);//order is kept in this array
		// this.volumes.push(volume);
		this.dispatchEvent({
			'type': 'filter_added',
			'scene': this,
			'filter': filter
		});
		return filter;
	}


	/**
	 *  Given a  line string, colors, and distance ranges  around the line, colorize the pointcloud based on the capsule distance around the line .
	 * @param {*} floatLineString  array of x,y,z values
	 * @param {*} floatColors array of r,g,b values
	 * @param {*} floatRanges array of min,max distance ranges values
	 * @returns
	 */
	addStaticLineDistanceColorFilter(floatLineString, floatColors, floatRanges) {//

		let numColors = floatColors.length / 3;
		let numRanges = floatRanges.length / 2;//should match numColors and order
		let numVertices = floatLineString.length / 3;


		//se sigue manejando el mismo filtro
		//no
		let filter = new PointCloudFilter(
			FilterOperationType.CAPSULE_DISTANCE,//operator value
			numVertices, //attribute index, not used as color is no attribute here. Set to 0. Can be used to store classification
			0, //kept offset initially zero
			numRanges, //same as num Colors
			FilterConstListType.TEXTURE_LIST,//float array is used
			[],//attribute list, unused
			[],//integer list not used
			[...floatRanges, ...floatColors, ...floatLineString]//float list with all values encoded
			//at runtime will be stored or encoded as texture and aligned to texture



		);

		//to avoid issues, is just a JSON definition
		//this.filters.push(filter);//order is kept in this array
		this.mixedFilters.push(filter);//order is kept in this array
		// this.volumes.push(volume);
		this.dispatchEvent({
			'type': 'filter_added',
			'scene': this,
			'filter': filter
		});
		return filter;
	}


	/**
	 *  Given a set of lines strings, color  the pointclouds around by their distance (capsule distance) using one or more distance ranges and solid colors
	 * @param {*} r
	 * @param {*} g
	 * @param {*} b
	 * @param {*} classification_value
	 * @returns
	 */
	addStaticBatchLineDistanceColorFilter(r, g, b, classification_value = 0) {//filter i set of objects containing all items, making easier to manage items

		let filter = new PointCloudFilter(
			FilterOperationType.COLORIZE,//operator value
			classification_value, //attribute index, not used as color is no attribute here. Set to 0. Can be used to store classification
			0, //optional second attribute index or value index, not used. Set to 0
			-1, //
			1,//float array is used
			[],//attribute list
			[],//integer list not used
			[r, g, b]//float list with color values

		);

		//to avoid issues, is just a JSON definition
		//this.filters.push(filter);//order is kept in this array
		this.mixedFilters.push(filter);//order is kept in this array
		// this.volumes.push(volume);
		this.dispatchEvent({
			'type': 'filter_added',
			'scene': this,
			'filter': filter
		});
		return filter;
	}




	//helper function to add coloring based on a predefined color gradient  as a Filter
	addStaticDistanceGradient(startDistance, endDistance, numColors, gradient) {//filter i set of objects containing all items, making easier to manage items

		let filter = new PointCloudFilter(
			FilterOperationType.DISTANCE_MAP,//operator value
			numColors,//attrIdx, how many colors
			0, //start index, ussualy zero in non flattened form
			2 + (numColors * 3),
			1,//float array is used
			[],//attribute list
			[],//integer list not used
			[startDistance, endDistance, ...gradient]//float list with color values

		);

		//to avoid issues, is just a JSON definition
		//this.filters.push(filter);//order is kept in this array
		this.mixedFilters.push(filter);//order is kept in this array
		// this.volumes.push(volume);
		this.dispatchEvent({
			'type': 'filter_added',
			'scene': this,
			'filter': filter
		});
		return filter;
	}




	//reads a given cluster and adds a Logic Filter
	//operator is  segment_cluster_id in[ id1,id2,...	]
	//This can later be
	addStaticClusterFilter(pointCluster) {//filter i set of objects containing all items, making easier to manage items

		let ids = pointCluster.segments.map(item => item.segmentId)
		let attributeList = ["seg_cluster_id"];
		let filter = new PointCloudFilter(
			FilterOperationType.IN, 0, 0, ids.length - 1, 1,
			attributeList,
			[],
			ids

		);

		//to avoid issues, is just a JSON definition

		this.addFilter(filter);//order is kept in this array

		this.dispatchEvent({
			'type': 'filter_added',
			'scene': this,
			'filter': filter
		});
		return filter;
	}


	addStaticStopFilter() {//filter i set of objects containing all items, making easier to manage items

		let filter = new PointCloudFilter(
			FilterOperationType.STOP, -1, -1, -1, -1,
			[],
			[],
			[]
		);

		// filter._intType= FilterOperationType.STOP; //this is a stop filter, no filter applied
		//to avoid issues, is just a JSON definition
		// this.filters.push(filter);//order is kept in this array
		// this.mixedFilters.push(filter);//order is kept in this array
		this.addFilter(filter);//add filter as a filter

		this.dispatchEvent({
			'type': 'filter_added',
			'scene': this,
			'filter': filter
		});
		return filter;
	}





	addOrientedImages(images) {
		this.orientedImages.push(images);
		this.scene.add(images.node);

		this.dispatchEvent({
			'type': 'oriented_images_added',
			'scene': this,
			'images': images
		});
	};

	removeOrientedImages(images) {
		let index = this.orientedImages.indexOf(images);
		if (index > -1) {
			this.orientedImages.splice(index, 1);

			this.dispatchEvent({
				'type': 'oriented_images_removed',
				'scene': this,
				'images': images
			});
		}
	};

	add360Images(images) {
		this.images360.push(images);
		this.scene.add(images.node);

		this.dispatchEvent({
			'type': '360_images_added',
			'scene': this,
			'images': images
		});
	}

	remove360Images(images) {
		let index = this.images360.indexOf(images);
		if (index > -1) {
			this.images360.splice(index, 1);

			this.dispatchEvent({
				'type': '360_images_removed',
				'scene': this,
				'images': images
			});
		}
	}

	addGeopackage(geopackage) {
		this.geopackages.push(geopackage);
		this.scene.add(geopackage.node);

		this.dispatchEvent({
			'type': 'geopackage_added',
			'scene': this,
			'geopackage': geopackage
		});
	};

	removeGeopackage(geopackage) {
		let index = this.geopackages.indexOf(geopackage);
		if (index > -1) {
			this.geopackages.splice(index, 1);

			this.dispatchEvent({
				'type': 'geopackage_removed',
				'scene': this,
				'geopackage': geopackage
			});
		}
	};

	removeVolume(volume) {


		let indexMixedFilter = this.mixedFilters.indexOf(volume);
		if (indexMixedFilter > -1) {
			this.mixedFilters.splice(indexMixedFilter, 1);
		}

		let index = this.volumes.indexOf(volume);
		if (index > -1) {
			this.volumes.splice(index, 1);

			this.dispatchEvent({
				'type': 'volume_removed',
				'scene': this,
				'volume': volume
			});
		}
		// removing mixed volumes

	};


	removeMixedFilterAt(index) {

		//will get removed
		let filter = this.mixedFilters.at(index)

		this.removeVolume(filter);
		this.removePolygonClipVolume(filter);


		// let indexVolumeFilter = this.volumes.indexOf(filter);
		// if (indexVolumeFilter > -1) {
		// 	this.volumes = this.volumes.splice(indexVolumeFilter, 1);
		// }


		// let indexPolygonClipFilter = this.polygonClipVolumes.indexOf(filter);
		// if (indexPolygonClipFilter > -1) {
		// 	this.polygonClipVolumes = this.polygonClipVolumes.splice(indexPolygonClipFilter, 1);
		// }


		let indexMixedFilter = this.mixedFilters.indexOf(filter);
		if (indexMixedFilter > -1) {
			// this.mixedFilters = this.mixedFilters.splice(indexMixedFilter, 1);
			// this.mixedFilters =
			this.mixedFilters.splice(indexMixedFilter, 1);
		}

		this.dispatchEvent({
			'type': 'filter_removed',
			'scene': this,
			'filter': filter
		});
	}

	//takes the last mixed filter and removes it
	removeLastMixedFilter() {

		//will get removed
		let filter = this.mixedFilters.pop()

		this.removeVolume(filter);
		this.removePolygonClipVolume(filter);


		//not in use but may be used from the UI
		this.dispatchEvent({
			'type': 'filter_removed',
			'scene': this,
			'filter': filter
		});
	}


	removeMixedFilter(filter) {

		//will get removed


		this.removeVolume(filter);
		this.removePolygonClipVolume(filter);


		// let indexVolumeFilter = this.volumes.indexOf(filter);
		// if (indexVolumeFilter > -1) {
		// 	this.volumes = this.volumes.splice(indexVolumeFilter, 1);
		// }


		// let indexPolygonClipFilter = this.polygonClipVolumes.indexOf(filter);
		// if (indexPolygonClipFilter > -1) {
		// 	this.polygonClipVolumes = this.polygonClipVolumes.splice(indexPolygonClipFilter, 1);
		// }



		let indexMixedFilter = this.mixedFilters.indexOf(filter);
		if (indexMixedFilter > -1) {
			// this.mixedFilters =
			this.mixedFilters.splice(indexMixedFilter, 1);
		}

		this.dispatchEvent({
			'type': 'filter_removed',
			'scene': this,
			'filter': filter
		});
	}



	// removing mixed volumes


	//takes all mixed filters and serializes them to JSON so they can be saved
	serializeMixedFilters() {
		let json = {
			'mixedFilters': []

		}
		try {

			// do not use instance as custom classes cannot be found
			for (let filter of this.mixedFilters) {
				// if (filter instanceof BoxVolume || filter instanceof PolygonClipVolume) {
				if (filter.intType === FilterIntType.BOXVOLUME || filter.intType === FilterIntType.POLYGON || filter.intType === FilterIntType.LINEBOXVOLUME || filter.intType === FilterIntType.TETBOXVOLUME || filter.intType === FilterIntType.TETVOLUME) {
					json.mixedFilters.push(filter.toJSON());
				} else if (filter.intType === FilterIntType.LOGICAL) {
					json.mixedFilters.push(filter.toJSON());
				}
				else if (filter.intType === FilterIntType.RENDERING) {
					json.mixedFilters.push(filter.toJSON());
				}

				else {
					console.warn("Unknown filter type", filter);
				}
			}


		} catch (e) {
			console.error("Error serializing mixed filters", e);
			let json = {
				'mixedFilters': []
			};
			return json;
		}
		return json;
	}



	deserializeMixedFilters(json) {
		if (json.mixedFilters) {
			for (let filterData of json.mixedFilters) {
				if (filterData.intType === FilterIntType.BOXVOLUME) {
					let filter = BoxVolume.fromJSON(filterData);
					this.addVolume(filter);
					// this.addFilter(filter);
				} else if (filterData.intType === FilterIntType.LINEBOXVOLUME) {
					let filter = LineBoxVolume.fromJSON(filterData);
					this.addVolume(filter);
					// this.addFilter(filter);


				}

				else if (filterData.intType === FilterIntType.TETBOXVOLUME) {
					let filter = TetrahedralBoxVolume.fromJSON(filterData);
					this.addVolume(filter);
				}
				else if (filterData.intType === FilterIntType.SPHEREVOLUME) {//may not be defined
					let filter = SphereVolume.fromJSON(filterData);
					this.addVolume(filter);
					// this.addFilter(filter);

				}
				else if (filterData.intType === FilterIntType.POLYGON) {
					let filter = PolygonClipVolume.fromJSON(filterData);
					this.addPolygonClipVolume(filter);
					// this.addFilter(filter);
				} else if (filterData.intType === FilterIntType.LOGICAL) {
					let filter = PointCloudFilter.fromJSON(filterData);
					this.addFilter(filter);
				} else {
					console.warn("Unknown filter type", filterData);
				}
			}
		}

	}

	addCameraAnimation(animation) {
		this.cameraAnimations.push(animation);
		this.dispatchEvent({
			'type': 'camera_animation_added',
			'scene': this,
			'animation': animation
		});
	};

	removeCameraAnimation(animation) {
		let index = this.cameraAnimations.indexOf(animation);
		if (index > -1) {
			this.cameraAnimations.splice(index, 1);

			this.dispatchEvent({
				'type': 'camera_animation_removed',
				'scene': this,
				'animation': animation
			});
		}
	};

	addPolygonClipVolume(volume) {
		// this.mixedVolumes.push(volume);//order is kept in this array
		// this.mixedFilters.push(volume);//order is kept in this array
		this.polygonClipVolumes.push(volume);
		this.addFilter(volume);//add volume as a filter
		this.dispatchEvent({
			"type": "polygon_clip_volume_added",
			"scene": this,
			"volume": volume
		});
	};

	removePolygonClipVolume(volume) {

		// let indexMixed = this.mixedVolumes.indexOf(volume);
		// if (indexMixed > -1) {
		// 	this.mixedVolumes.splice(indexMixed, 1);
		// 	// this.dispatchEvent({
		// 	// 	"type": "polygon_clip_volume_removed",
		// 	// 	"scene": this,
		// 	// 	"volume": volume
		// 	// });
		// }

		// let indexMixedFilter = this.mixedFilters.indexOf(volume);
		// if (indexMixedFilter > -1) {
		// 	this.mixedFilters.splice(indexMixedFilter, 1);
		// }

		let index = this.polygonClipVolumes.indexOf(volume);
		if (index > -1) {
			this.polygonClipVolumes.splice(index, 1);
			this.dispatchEvent({
				"type": "polygon_clip_volume_removed",
				"scene": this,
				"volume": volume
			});
		}

	};

	addMeasurement(measurement) {
		measurement.lengthUnit = this.lengthUnit;
		measurement.lengthUnitDisplay = this.lengthUnitDisplay;
		this.measurements.push(measurement);
		this.dispatchEvent({
			'type': 'measurement_added',
			'scene': this,
			'measurement': measurement
		});
	};

	removeMeasurement(measurement) {
		let index = this.measurements.indexOf(measurement);
		if (index > -1) {
			this.measurements.splice(index, 1);
			this.dispatchEvent({
				'type': 'measurement_removed',
				'scene': this,
				'measurement': measurement
			});
		}
	}

	addProfile(profile) {
		this.profiles.push(profile);
		this.dispatchEvent({
			'type': 'profile_added',
			'scene': this,
			'profile': profile
		});
	}

	removeProfile(profile) {
		let index = this.profiles.indexOf(profile);
		if (index > -1) {
			this.profiles.splice(index, 1);
			this.dispatchEvent({
				'type': 'profile_removed',
				'scene': this,
				'profile': profile
			});
		}
	}

	removeAllMeasurements() {
		let removableMeasurements = this.measurements.filter(m => {
			let componentId = m ? m.componentId : undefined;
			if (typeof componentId === "string") {
				return componentId.trim() === "";
			}
			return !componentId;
		});

		while (this.measurements.length > 0) {
			this.removeMeasurement(this.measurements[0]);
		}

		while (this.profiles.length > 0) {
			this.removeProfile(this.profiles[0]);
		}

		while (this.volumes.length > 0) {
			this.removeVolume(this.volumes[0]);
		}
	}

	removeAllClipVolumes() {
		let clipVolumes = this.volumes.filter(volume => volume.clip === true);
		for (let clipVolume of clipVolumes) {
			this.removeVolume(clipVolume);
		}

		while (this.polygonClipVolumes.length > 0) {
			this.removePolygonClipVolume(this.polygonClipVolumes[0]);
		}
	}

	removeAllMixedFilters() {
		const filters = [...this.mixedFilters];
		for (let filter of filters) {
			this.removeMixedFilter(filter);
		}
		this.mixedFilters = [];

		this.dispatchEvent({
			type: "mixed_filters_cleared",
			scene: this
		});
	}

	getActiveCamera() {

		if (this.overrideCamera) {
			return this.overrideCamera;
		}

		if (this.cameraMode === CameraMode.PERSPECTIVE) {
			return this.cameraP;
		} else if (this.cameraMode === CameraMode.ORTHOGRAPHIC) {
			return this.cameraO;
		} else if (this.cameraMode === CameraMode.VR) {
			return this.cameraVR;
		}

		return null;
	}

	initialize() {

		this.referenceFrame = new Object3D();
		this.referenceFrame.matrixAutoUpdate = false;
		this.scenePointCloud.add(this.referenceFrame);

		this.cameraP.up.set(0, 0, 1);
		this.cameraP.position.set(1000, 1000, 1000);
		this.cameraO.up.set(0, 0, 1);
		this.cameraO.position.set(1000, 1000, 1000);
		//this.camera.rotation.y = -Math.PI / 4;
		//this.camera.rotation.x = -Math.PI / 6;
		this.cameraScreenSpace.lookAt(new Vector3(0, 0, 0), new Vector3(0, 0, -1), new Vector3(0, 1, 0));

		this.directionalLight = new DirectionalLight(0xffffff, 0.5);
		this.directionalLight.position.set(10, 10, 10);
		this.directionalLight.lookAt(new Vector3(0, 0, 0));
		this.scenePointCloud.add(this.directionalLight);

		let light = new AmbientLight(0x555555); // soft white light
		this.scenePointCloud.add(light);

		{ // background
			let texture = Utils.createBackgroundTexture(512, 512);

			texture.minFilter = texture.magFilter = NearestFilter;
			texture.minFilter = texture.magFilter = LinearFilter;
			let bg = new Mesh(
				//new PlaneBufferGeometry(2, 2, 1),
				new PlaneGeometry(2, 2, 1),
				new MeshBasicMaterial({
					map: texture
				})
			);
			bg.material.depthTest = false;
			bg.material.depthWrite = false;
			this.sceneBG.add(bg);
		}

		// { // lights
		// 	{
		// 		let light = new DirectionalLight(0xffffff);
		// 		light.position.set(10, 10, 1);
		// 		light.target.position.set(0, 0, 0);
		// 		this.scene.add(light);
		// 	}

		// 	{
		// 		let light = new DirectionalLight(0xffffff);
		// 		light.position.set(-10, 10, 1);
		// 		light.target.position.set(0, 0, 0);
		// 		this.scene.add(light);
		// 	}

		// 	{
		// 		let light = new DirectionalLight(0xffffff);
		// 		light.position.set(0, -10, 20);
		// 		light.target.position.set(0, 0, 0);
		// 		this.scene.add(light);
		// 	}
		// }
	}

	addAnnotation(position, args = {}) {
		if (position instanceof Array) {
			args.position = new Vector3().fromArray(position);
		} else if (position.x != null) {
			args.position = position;
		}
		let annotation = new Annotation(args);
		this.annotations.add(annotation);

		return annotation;
	}

	getAnnotations() {
		return this.annotations;
	};

	removeAnnotation(annotationToRemove) {
		this.annotations.remove(annotationToRemove);
	}
};
