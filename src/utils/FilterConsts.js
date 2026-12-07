const _reverseLookupCache = new WeakMap();

export function getEnumName(enumClass, value) {
	let map = _reverseLookupCache.get(enumClass);
	if (!map) {
		map = new Map();
		for (const [key, val] of Object.entries(enumClass)) {
			if (typeof val === "number") {
				map.set(val, key);
			}
		}
		_reverseLookupCache.set(enumClass, map);
	}
	return map.get(value) ?? null;
}

export class FilterIntType {
	static MIXEDFILTER = 0; // All filters have this as well

	static BOXVOLUME = 1; //volume filter
	static SPHEREVOLUME = 2; //sphere filter

	static TETBOXVOLUME = 3; //single box made of tetrahedrals. Only 6 per box


	static POLYGON = 4; // alias for PolygonClipVolume

	static TETCOLLECTIONVOLUME = 5; //Collection of logically connected tetrahedrals, NO single tet is dangling.

	static LINEBOXVOLUME = 6; //line distance filter. Box drawn around a line, horizontally aligned. Simillar to profile definition.
	static LINECYLINDERVOLUME = 7; //cylinder filter, mayu use 3
	static LINEDISTANCEVOLUME = 8; //cylinder filter based on distance from the line to the nearest points




	static LOGICAL = 10; //point cloud volume filter, i.e. a point cloud is used as a filter

	static RENDER = 11; //RENDER POINTS ACCORDING TO DISTANCE TO LINE SEGMENTS
	static NONE = 255; //no filter

	static getName(value) {
		return getEnumName(this, value);
	}
}





export class FilterConstListType {

	static INTEGER_LIST = 0;
	static FLOAT_LIST = 1;
	static TEXTURE_LIST = 2;

	static getName(value) {
		return getEnumName(this, value);
	}
}

//THE REAL ISSUE IS HOW TO ENCODE LOGIC OPERATIONS BETWEEN FILTERS TO BE APPLICABLE TO A POINTCLOUD
export class FilterOperationType {


	static EQUALS_CONST = 0; //TESTED OK
	static EQUALS_ATTR = 1;

	static LESS_CONST = 2; //TESTED OK
	static LESS_ATTR = 3;
	static LEQ_CONST = 4; //TESTED OK
	static LEQ_ATTR = 5;
	static GREATER_CONST = 6; //TESTED OK
	static GREATER_ATTR = 7;
	static GREATEREQ_CONST = 8; //TESTED OK
	static GREATEREQ_ATTR = 9;

	static RANGE_INCINC = 10;//  between //TESTED OK
	static RANGE_EXINC = 11;// TESTED OK
	static RANGE_INCEX = 12;// TESTED OK
	static RANGE_EXEX = 13;// TESTED OK

	static IN = 14;//list of discrete values // TESTED OK
	static OUT = 15;// outside of a list of discrete values // TESTED OK

	static DISTINCT_CONST = 16;//distinct values than a constant // TESTED OK
	static DISTINCT_ATTR = 17;//distinct values than an attribute

	static OUTSIDE_RANGE_INCINC = 18;//outside of a range, exclusive  EQUALS TO NOT 10, EXCLUDING VALUES // TESTED OK
	static OUTSIDE_RANGE_EXINC = 19;//outside of a range, clusive exclusive, EQUALS NOT 11, INCLUDING LOWER VALUE, EXCLUDING HIGHER VALUE // TESTED OK
	static OUTSIDE_RANGE_INCEX = 20;//outside of a range, excluding lower value and  including higher value // TESTED OK
	static OUTSIDE_RANGE_EXEX = 21;//outside of a range, INCLUDING BITH LOWER AND HIGHER VALUES, EQUALS NOT 13 // TESTED OK

	static AND = 22;//logical AND operation between two filters // TODO  but is default behaviour for filtering
	static OR = 23;//logical OR operation between two filters  // TODO  Means to signal  an OR operation with the next result
	static NOT = 24;//logical NOT operation on a filter  // TODO
	static XOR = 25;//logical XOR operation between two filters  // TODO

	static COLORIZE = 100;//filter encodes color in float array and sets start index. Color is vec3??? Side effect is to set highlight color
	static DISTANCE_MAP = 101;//filter encodes color in float array and sets start index. Color is vec3??? Side effect is to set highlight color
	static CAPSULE_DISTANCE = 102;//render filter encoding number of colors, color ranges,  line vertices




	static STOP = 254;
	static ALL = 255;

	static getName(value) {
		return getEnumName(this, value);
	}

};

//deprecated
export class FilterRenderOperationType {
	static COLORIZE = 100;//filter encodes color in float array and sets start index. Color is vec3??? Side effect is to set highlight color
	static DISTANCE_MAP = 101;//filter encodes color in float array and sets start index. Color is vec3??? Side effect is to set highlight color

	static CAPSULE_DISTANCE = 102;//render

	static getName(value) {
		return getEnumName(this, value);
	}
}

// export class FilterArrayType {
// 	//for the array types on filters , three options exist
// 	static INTEGER_FILTER_ARRAY = 0;
// 	static FLOAT_FILTER_ARRAY = 1;
// 	static TEXTURE_FILTER_ARRAY = 2;
// }