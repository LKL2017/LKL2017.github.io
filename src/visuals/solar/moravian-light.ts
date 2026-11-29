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

// Soft shoulder roll-off preserves deep sapphire saturation while lifting specular peaks cleanly.
vec3 crystalTone(vec3 x) {
  return 1. - exp(-x * 1.48);
}

void main() {
  float r = length(vPoint.xy);
  float breath = .88 + .12 * cos(uTime * 1.34);
  if (vSurface.w < 0.) {
    // Tight outer contour aura with subtle spectral separation (cyan inner lip -> deep sapphire edge).
    float distance = vBarycentric.x;
    float cap = smoothstep(0., .10, vBarycentric.y) * (1. - smoothstep(.90, 1., vBarycentric.y));
    float fringe = exp(-distance * 4.4) * (1. - smoothstep(.64, 1., distance));
    float contour = mix(.58, 1., smoothstep(.18, .86, r));
    vec3 coolTint = mix(vec3(.42, .76, 1.), vec3(.14, .38, .98), smoothstep(.05, .65, distance));
    vec3 warmTint = mix(vec3(1., .68, .32), vec3(.96, .38, .12), smoothstep(.05, .65, distance));
    vec3 tint = mix(warmTint, coolTint, uCooling);
    float alpha = fringe * cap * contour * breath * (-vSurface.w) * 1.24 * uOpacity;
    finalColor = vec4(tint * alpha, alpha);
    return;
  }

  // Barycentric distances give each real ridge a crisp crystalline edge and luminous shoulder.
  vec3 pixelDistance = vBarycentric / max(fwidth(vBarycentric), vec3(.0001));
  float ridge = min(pixelDistance.x, min(pixelDistance.y, pixelDistance.z));
  float ridgeCore = exp(-ridge * 1.45);
  float ridgeGlow = exp(-ridge * .30);

  float facing = vSurface.x;
  float side = vSurface.y;
  float rise = vSurface.z;
  float flare = vSurface.w * smoothstep(.46, 1., rise);

  // Subtle crystalline internal caustic shimmer gliding across angled facets.
  float facetWave = .5 + .5 * sin(vPoint.x * 11.5 - vPoint.y * 8.2 + vPoint.z * 6.5 - uTime * 1.55);
  float caustic = pow(facetWave, 3.2) * (.22 + .78 * side) * (1. - .35 * rise);

  float glass = exp(-r * r * 5.2) * (.70 + .30 * facing);
  vec2 fromCore = vPoint.xy - vec2(-.060, -.035);
  float heart = exp(-dot(fromCore, fromCore) * 21.) * breath;
  float path = max(r, rise * .7 + .26);
  float swell = .5 + .5 * cos(path * 9. + vPoint.y * 1.6 + vPoint.z * .4 - uTime * 2.45);
  float current = smoothstep(.40, .98, swell) * (.38 + .62 * (1. - path * .56));
  float fromIgnition = (path - uTravel) * 5.;
  float ignition = uIgnition * exp(-fromIgnition * fromIgnition);

  // Fresnel-like tip sheen: steeper facets catch crisp ice-blue edge light.
  float fresnel = pow(1. - clamp(facing, 0., 1.), 2.2) * (.30 + .70 * side);

  float transmission = .085 + glass * .34 + heart * .56
    + current * (.13 + side * .15) + caustic * .10 + ignition * .26;
  float ridgeLight = ridgeGlow * (.08 + side * .09 + current * .10 + fresnel * .08)
    + ridgeCore * (.08 + side * .17 + current * .18 + ignition * .28);

  vec3 shadow = mix(vec3(.18, .045, .025), vec3(.026, .058, .22), uCooling);
  vec3 deepBody = mix(vec3(1., .42, .11), vec3(.09, .33, 1.), uCooling);
  vec3 prism = mix(vec3(1., .74, .38), vec3(.34, .74, 1.), uCooling);
  vec3 highlight = mix(vec3(1., .92, .72), vec3(.78, .92, 1.), uCooling);

  vec3 light = shadow * (.54 + .46 * side)
    + deepBody * (transmission + ridgeLight * .88)
    + prism * (caustic * .18 + fresnel * .20 + ridgeGlow * (.10 + current * .12))
    + highlight * (heart * .42 + ridgeCore * (.20 + current * .34) + flare * (.24 + ridgeCore * .78));

  vec3 mapped = crystalTone(light);
  finalColor = vec4(mapped * uOpacity, uOpacity);
}`;

export const glintVertex = `#version 300 es
precision highp float;
in vec2 aPosition;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

void main() {
  vUV = aPosition;
  vec3 screen = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.);
  gl_Position = vec4(screen.xy, 0., 1.);
}`;

export const glintFragment = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 finalColor;
uniform float uIntensity;
uniform float uCooling;

void main() {
  vec2 p = vUV;
  float r = length(p);
  if (r > 1. || uIntensity < .005) discard;
  // Crisp optical 4-point diffraction star-glint rotated slightly for a crystalline feel.
  vec2 rot = vec2(p.x * .966 - p.y * .259, p.x * .259 + p.y * .966);
  vec2 a = abs(rot);
  float primary = exp(-(a.y * 28. + a.x * 3.4)) + exp(-(a.x * 28. + a.y * 3.4));
  vec2 diag = abs(vec2(rot.x + rot.y, rot.x - rot.y) * .7071);
  float secondary = .38 * (exp(-(diag.y * 24. + diag.x * 6.5)) + exp(-(diag.x * 24. + diag.y * 6.5)));
  float core = exp(-r * r * 52.) * 1.15 + exp(-r * r * 9.5) * .30;
  float edge = 1. - smoothstep(.55, 1., r);
  float energy = (core + (primary * .72 + secondary) * edge) * uIntensity;
  vec3 tint = mix(vec3(1., .86, .62), vec3(.58, .85, 1.), uCooling);
  vec3 col = mix(tint, vec3(.96, .99, 1.), clamp(core * .85, 0., 1.));
  vec3 mapped = 1. - exp(-col * energy * 1.35);
  float alpha = min(1., energy);
  finalColor = vec4(mapped * alpha, alpha);
}`;
