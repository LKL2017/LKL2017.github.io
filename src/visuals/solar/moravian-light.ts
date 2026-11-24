export const vertex = `#version 300 es
precision highp float;
in vec3 aPosition;
in vec3 aBarycentric;
in vec4 aSurface;
out vec3 vPoint;
out vec3 vBarycentric;
out vec4 vSurface;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

void main() {
  vPoint = aPosition;
  vBarycentric = aBarycentric;
  vSurface = aSurface;
  vec3 screen = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition.xy, 1.);
  gl_Position = vec4(screen.xy, 0., 1.);
}`;

export const fragment = `#version 300 es
precision highp float;
in vec3 vPoint;
in vec3 vBarycentric;
in vec4 vSurface;
out vec4 finalColor;
uniform float uCooling;
uniform float uOpacity;
uniform float uTime;
uniform float uIgnition;
uniform float uTravel;

void main() {
  float r = length(vPoint.xy);
  float breath = .88 + .12 * cos(uTime * 1.34);
  if (vSurface.w < 0.) {
    // Each strip follows a visible contour edge, with no radial background pass.
    float distance = vBarycentric.x;
    float cap = smoothstep(0., .10, vBarycentric.y) * (1. - smoothstep(.90, 1., vBarycentric.y));
    float fringe = exp(-distance * 5.) * (1. - smoothstep(.62, 1., distance));
    float contour = mix(.55, 1., smoothstep(.2, .85, r));
    vec3 tint = mix(vec3(1., .46, .18), vec3(.19, .47, 1.), uCooling);
    float alpha = fringe * cap * contour * breath * (-vSurface.w) * uOpacity;
    finalColor = vec4(tint * alpha, alpha);
    return;
  }

  // Barycentric distances give each real ridge a soft shoulder and a fine highlight.
  vec3 pixelDistance = vBarycentric / max(fwidth(vBarycentric), vec3(.0001));
  float ridge = min(pixelDistance.x, min(pixelDistance.y, pixelDistance.z));
  float ridgeCore = exp(-ridge * 1.30);
  float ridgeGlow = exp(-ridge * .32);

  float facing = vSurface.x;
  float side = vSurface.y;
  float rise = vSurface.z;
  float flare = vSurface.w * smoothstep(.52, 1., rise);
  float glass = exp(-r * r * 5.5) * (.72 + .28 * facing);
  vec2 fromCore = vPoint.xy - vec2(-.065, -.04);
  float heart = exp(-dot(fromCore, fromCore) * 23.) * breath;
  float path = max(r, rise * .7 + .26);
  float swell = .5 + .5 * cos(path * 9. + vPoint.y * 1.6 + vPoint.z * .4 - uTime * 2.45);
  float current = smoothstep(.43, .98, swell) * (.36 + .64 * (1. - path * .58));
  float fromIgnition = (path - uTravel) * 5.;
  float ignition = uIgnition * exp(-fromIgnition * fromIgnition);
  float transmission = .085 + glass * .29 + heart * .43
    + current * (.11 + side * .13) + ignition * .22;
  float ridgeLight = ridgeGlow * (.07 + side * .07 + current * .08)
    + ridgeCore * (.05 + side * .13 + current * .14 + ignition * .22);

  vec3 shadow = mix(vec3(.16, .048, .027), vec3(.032, .075, .23), uCooling);
  vec3 color = mix(vec3(1., .41, .12), vec3(.12, .37, 1.), uCooling);
  vec3 highlight = mix(vec3(1., .87, .60), vec3(.65, .85, 1.), uCooling);
  vec3 light = shadow * (.58 + .42 * side) + color * (transmission + ridgeLight);
  light += highlight * (heart * .46 + ridgeLight * (.22 + current * .42) + flare * (.16 + ridgeCore * .62));
  finalColor = vec4(min(light, vec3(1.)) * uOpacity, uOpacity);
}`;
