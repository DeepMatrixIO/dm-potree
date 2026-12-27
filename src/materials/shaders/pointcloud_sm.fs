#version 300 es
precision highp float;
precision highp int;

in vec3 vColor;
in float vLinearDepth;

out vec4 fragColor;

void main()
{
	fragColor = vec4(vLinearDepth, vLinearDepth / 30.0, vLinearDepth / 30.0, 1.0);
}
