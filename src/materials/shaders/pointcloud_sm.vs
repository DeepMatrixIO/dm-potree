#version 300 es
precision mediump float;
precision mediump int;

in vec3 position;
in vec3 color;

uniform mat4 modelMatrix;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;

uniform float uScreenWidth;
uniform float uScreenHeight;
uniform float fov;
uniform float near;
uniform float far;
uniform bool uUseOrthographicCamera;
uniform float uOrthoWidth;

uniform float size;
uniform float minSize;
uniform float maxSize;
uniform float uSpacing;
uniform float uOctreeSpacing;
uniform float uOctreeSize;
uniform float uLevel;
uniform float uVNStart;

uniform sampler2D visibleNodes;

out float vLinearDepth;
out vec3 vColor;

vec3 vViewPosition;
float vRadius;

#define PI 3.141592653589793

#if defined(adaptive_point_size)
float numberOfOnes(float number, float index)
{
	float tmp = mod(number, pow(2.0, index + 1.0));
	float numOnes = 0.0;
	for (float i = 0.0; i < 8.0; i++)
	{
		if (mod(tmp, 2.0) != 0.0)
		{
			numOnes++;
		}
		tmp = floor(tmp / 2.0);
	}
	return numOnes;
}

bool isBitSet(float number, float index)
{
	return mod(floor(number / pow(2.0, index)), 2.0) != 0.0;
}

float getLOD()
{
	vec3 offset = vec3(0.0, 0.0, 0.0);
	float iOffset = uVNStart;
	float depth = uLevel;
	for (float i = 0.0; i <= 30.0; i++)
	{
		float nodeSizeAtLevel = uOctreeSize / pow(2.0, i + uLevel);

		vec3 index3d = (position - offset) / nodeSizeAtLevel;
		index3d = floor(index3d + 0.5);
		float index = 4.0 * index3d.x + 2.0 * index3d.y + index3d.z;

		vec4 value = texture(visibleNodes, vec2(iOffset / 2048.0, 0.0));
		float mask = value.r * 255.0;
		if (isBitSet(mask, index))
		{
			iOffset = iOffset + value.g * 255.0 * 256.0 + value.b * 255.0 + numberOfOnes(mask, index - 1.0);
			depth++;
		}
		else
		{
			return depth;
		}

		offset = offset + (vec3(1.0, 1.0, 1.0) * nodeSizeAtLevel * 0.5) * index3d;
	}

	return depth;
}

float getPointSizeAttenuation()
{
	return pow(2.0, getLOD());
}
#endif

float getPointSize()
{
	float pointSize = 1.0;

	float slope = tan(fov / 2.0);
	float projFactor = -0.5 * uScreenHeight / (slope * vViewPosition.z);

	float r = uOctreeSpacing * 1.5;
	vRadius = r;
#if defined fixed_point_size
	pointSize = size;
#elif defined attenuated_point_size
	if (uUseOrthographicCamera)
	{
		pointSize = size;
	}
	else
	{
		pointSize = pointSize * projFactor;
	}
#elif defined adaptive_point_size
	if (uUseOrthographicCamera)
	{
		float worldSpaceSize = 1.5 * size * r / getPointSizeAttenuation();
		pointSize = (worldSpaceSize / uOrthoWidth) * uScreenWidth;
	}
	else
	{
		float worldSpaceSize = 1.5 * size * r / getPointSizeAttenuation();
		pointSize = worldSpaceSize * projFactor;
	}
#endif

	pointSize = max(minSize, pointSize);
	pointSize = min(maxSize, pointSize);

	vRadius = pointSize / projFactor;

	return pointSize;
}

void main()
{
	vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
	vViewPosition = mvPosition.xyz;
	gl_Position = projectionMatrix * mvPosition;
	vLinearDepth = gl_Position.w;
	vColor = color;

	float pointSize = getPointSize();
	gl_PointSize = pointSize;
}
