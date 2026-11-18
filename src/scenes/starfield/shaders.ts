import { GALAXY_NOISE } from './noise.ts';
import { GALAXY_STRUCTURE } from './galaxy.ts';

const matrices = `
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
`;
/** The disk projection and its inverse are shared by both shader paths.
 * Only star centers are projected; their screen-space glow stays circular. */
const diskProjection = `
uniform float uAxisRatio;
uniform float uViewAngle;
vec2 rotatePlane(vec2 p, float angle) {
  float c = cos(angle), s = sin(angle);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}
vec2 projectDisk(vec2 p) {
  return rotatePlane(vec2(p.x, p.y * uAxisRatio), uViewAngle);
}
vec2 unprojectDisk(vec2 p) {
  vec2 aligned = rotatePlane(p, -uViewAngle);
  return vec2(aligned.x, aligned.y / uAxisRatio);
}
`;
export const NEBULA_VERTEX = `
in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
uniform vec2 uResolution;
${matrices}
void main() {
  vUV = aUV;
  vec3 screen = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition * uResolution, 1.0);
  gl_Position = vec4(screen.xy, 0.0, 1.0);
}`;
export const NEBULA_FRAGMENT = `
precision highp float;
in vec2 vUV;
out vec4 finalColor;
uniform vec2 uResolution;
uniform vec2 uCenter;
uniform float uRadius;
uniform float uRotation;
uniform float uNoiseTime;
uniform float uSeed;
uniform float uIntensity;
uniform float uDetail;
uniform sampler2D uDensityMap;
${diskProjection}
${GALAXY_NOISE}
void main() {
  vec2 screen = (vUV * uResolution - uCenter) / uRadius;
  vec2 plane = unprojectDisk(screen);
  vec2 rest = rotatePlane(plane, -uRotation);
  float r = length(rest);

  // A stationary, screen-space far haze anchors the rotating disk.
  vec2 farPos = (vUV - .5) * vec2(uResolution.x / uResolution.y, 1.0);
  float veil = fbm3D(vec3(farPos * .9 + 17.0, uSeed * 7.0), 2) * .5 + .5;
  vec3 background = vec3(.004, .006, .014) + vec3(.014,.018,.042) * veil * veil;

  // Broad connected arm envelopes use the same logarithmic shape as the stars.
  // The density map modulates the envelopes; it no longer fills the whole sky.
  vec2 map = texture(uDensityMap, rest / 3.0 + .5).rg;
  float density = pow(map.r, .72);
  float theta = log(max(r, ${GALAXY_STRUCTURE.armStart}) / ${GALAXY_STRUCTURE.armStart}) / ${GALAXY_STRUCTURE.pitch} + ${GALAXY_STRUCTURE.armPhase};
  float across = sin(atan(rest.y, rest.x) - theta) * r;
  float width = .065 + r * .075;
  float arm = exp(-pow(across / width, 2.0));
  float shoulders = exp(-pow(across / (width * 3.1), 2.0));
  float envelope = arm * .50 + shoulders * .48 + density * .32;

  // Low-frequency mass sets the large shapes. Medium/fine noise adds gentle
  // variation without subtractive dust islands or hard dark patches.
  vec3 pos = vec3(rest * 1.1, uSeed * 10.0 + uNoiseTime * .35);
  float broad = fbm3D(pos, 3);
  vec2 warp = vec2(snoise3D(pos * .7 + 12.0), snoise3D(pos * .7 + 29.0));
  vec3 folded = vec3(rest + warp * .075, pos.z);
  float medium = fbm3D(folded * vec3(3.1, 3.1, 1.0), 3);
  float fine = uDetail > .5 ? fbm3D(folded * vec3(12.0, 12.0, 1.0), 2) : 0.0;
  float spiral = spiralNoise(pos * .25, fract(uSeed));
  float mass = clamp(.86 + broad * .48 + medium * .10 + spiral * .04, .50, 1.3);
  float diffuse = exp(-r * r * 1.4) * (.07 + .05 * broad);
  float gas = envelope * mass + diffuse;
  gas *= smoothstep(.045, .15, r) * (1.0 - smoothstep(.95, 1.36, r));
  gas *= 1.0 + fine * .10;

  // Color follows a slow regional field, never a cyclic rainbow lookup.
  float coolVariation = smoothstep(-.35, .38, broad);
  vec3 color = mix(vec3(.20,.30,.70), vec3(.40,.27,.66), coolVariation);
  float hii = smoothstep(.12, .38, map.g / max(map.r, .012));
  color = mix(color, vec3(.65,.24,.43), hii * .38);
  vec3 clouds = color * gas * uIntensity;

  float bulge = exp(-r * r * 56.0);
  vec3 nucleus = vec3(1.0,.69,.38) * bulge * .21;
  float hole = 1.0 - smoothstep(.012,.025,r);
  float ring = exp(-pow((r - .027) * 190.0, 2.0));
  vec3 light = background + (clouds + nucleus) * (1.0 - hole * .96) + vec3(.84,.57,.30) * ring * .16;
  light = vec3(1.0) - exp(-light * 1.25);
  finalColor = vec4(light,1.0);
}`;
export const STAR_VERTEX = `
in vec2 aPosition;
in vec2 aUV;
in vec4 aStar;
in vec4 aColor;
in float aRank;
in float aField;
out vec2 vUV;
out vec4 vColor;
out float vVisible;
uniform vec2 uCenter;
uniform float uRadius;
uniform float uFieldRadius;
uniform float uRotation;
uniform float uTwinkleTime;
uniform float uTwinkleFloor;
uniform float uBrightness;
uniform float uFraction;
${diskProjection}
${matrices}
void main() {
  bool field = aField > .5;
  float angle = aStar.y + (field ? 0.0 : uRotation);
  vec2 world = vec2(cos(angle),sin(angle)) * aStar.x;
  vec2 center = uCenter + (field ? world * uFieldRadius : projectDisk(world) * uRadius);
  vec2 pixel = center + aPosition * aStar.z;
  vec3 screen = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(pixel,1.0);
  gl_Position = vec4(screen.xy,0.0,1.0);
  float pulse = mix(uTwinkleFloor,1.0,.5+.5*sin(uTwinkleTime*(1.0+aStar.w*.1)+aStar.w));
  float twinkle = aStar.w < 0.0 ? 1.0 : pulse;
  vColor = vec4(aColor.rgb,aColor.a*twinkle*uBrightness);
  vUV = aUV;
  vVisible = step(aRank,uFraction);
}`;
export const STAR_FRAGMENT = `
precision highp float;
in vec2 vUV;
in vec4 vColor;
in float vVisible;
out vec4 finalColor;
void main() {
  vec2 uv = vUV * 2.0 - 1.0;
  float r2 = dot(uv,uv);
  if(r2 > 1.0 || vVisible < .5) discard;
  float core = exp(-r2*115.0);
  float glow = exp(-r2*9.0)*.22;
  float alpha = (core+glow)*vColor.a;
  vec3 color = mix(vColor.rgb,vec3(1.0),core*.65);
  finalColor = vec4(color*alpha,alpha);
}`;
