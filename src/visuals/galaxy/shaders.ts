import { GALAXY_FLOW, GALAXY_STRUCTURE, MORPH_SOURCES_PER_ARM } from './galaxy.ts';

const matrices = `
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
`;
/** Only star centers are projected; their screen-space cores stay circular. */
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
`;
export const NUCLEUS_VERTEX = `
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
export const NUCLEUS_FRAGMENT = `
precision highp float;
in vec2 vUV;
out vec4 finalColor;
uniform vec2 uResolution;
uniform vec2 uCenter;
uniform float uRadius;
uniform float uAxisRatio;
uniform float uNucleusGain;
uniform float uNucleusScale;
uniform float uNucleusWarmth;
void main() {
  vec2 screen = (vUV * uResolution - uCenter) / (uRadius * uNucleusScale);
  // The only diffuse light belongs to the stellar bulge, over a black sky.
  vec2 bulgePos = vec2(screen.x, screen.y / mix(uAxisRatio, 1.0, .55));
  float bulgeR2 = dot(bulgePos, bulgePos);
  vec3 nucleus = vec3(.85,.49,.22) * exp(-bulgeR2 * 32.0) * .12
    + vec3(1.0,.75,.45) * exp(-bulgeR2 * 130.0) * .48
    + vec3(1.0,.94,.79) * exp(-bulgeR2 * 1400.0) * .66;
  vec3 cold = nucleus.r * vec3(.78, .88, 1.0);
  nucleus = mix(cold, nucleus, uNucleusWarmth);
  finalColor = vec4(vec3(1.0) - exp(-nucleus * 1.25 * uNucleusGain), 1.0);
}`;
export const STAR_VERTEX = `#version 300 es
precision highp float;
in vec2 aPosition;
in vec2 aUV;
in vec4 aStar;
in vec4 aColor;
in float aRank;
// Arm 0/1, bulge 2, distant field 3. Existing attribute slots are reused:
// arms store initial flow phase/lane in aStar.xy; static stars store radius/angle.
// Negative arm phases mark stars eligible for the bounded butterfly-source drift.
in float aPopulation;
out vec2 vUV;
out vec4 vColor;
out float vVisible;
out float vPointRadius;
out float vTintMask;
out vec3 vCoreTint;
uniform vec2 uCenter;
uniform float uRadius;
uniform float uFieldRadius;
uniform float uFlowPhase;
uniform float uSourceFlowPhase;
uniform vec2 uArmTravel;
uniform float uBulgeGain;
uniform float uRevealRadius;
uniform float uFrontGain;
uniform float uRibbonPhase;
uniform float uRibbonWidth;
uniform float uRibbonEnabled;
uniform vec3 uCoreTint;
uniform vec3 uRibbonColor0;
uniform vec3 uRibbonColor1;
uniform vec3 uRibbonColor2;
uniform vec3 uRibbonColor3;
uniform float uTwinkleTime;
uniform float uTwinkleFloor;
uniform float uBrightness;
uniform float uNucleusWarmth;
uniform float uFraction;
${diskProjection}
${matrices}
vec3 ribbonColor(float coordinate) {
  float slot = fract(coordinate) * 4.0;
  float blend = smoothstep(.12, .88, fract(slot));
  if (slot < 1.0) return mix(uRibbonColor0, uRibbonColor1, blend);
  if (slot < 2.0) return mix(uRibbonColor1, uRibbonColor2, blend);
  if (slot < 3.0) return mix(uRibbonColor2, uRibbonColor3, blend);
  return mix(uRibbonColor3, uRibbonColor0, blend);
}
void main() {
  bool field = aPopulation > 2.5;
  bool flowing = aPopulation < 1.5;
  vec2 world = vec2(cos(aStar.y),sin(aStar.y)) * aStar.x;
  vec3 color = aColor.rgb;
  float life = field || flowing ? 1.0 : uBulgeGain;
  float tintMask = 0.0;
  vCoreTint = uCoreTint;
  if (flowing) {
    float flow = aStar.x < 0.0 ? uSourceFlowPhase : uFlowPhase;
    float basePhase = fract(abs(aStar.x) + flow * (.85 + aRank * .30));
    float travel = aPopulation < .5 ? uArmTravel.x : uArmTravel.y;
    float phase = basePhase + travel;
    float radius = ${GALAXY_STRUCTURE.armStart} + pow(phase, ${GALAXY_FLOW.radialPower}) * ${GALAXY_FLOW.radialSpan};
    float angle = log(radius / ${GALAXY_STRUCTURE.armStart}) / ${GALAXY_STRUCTURE.pitch}
      + aPopulation * 3.14159265359 + ${GALAXY_STRUCTURE.armPhase};
    vec2 radial = vec2(cos(angle), sin(angle));
    float spread = aStar.y * (.035 + radius * .065);
    world = radial * radius + vec2(-radial.y, radial.x) * spread;
    // Core-born gold joins the cool arm palette as it leaves the nucleus.
    float bornWarm = step(.95, aColor.r) * (1.0 - step(.60, aColor.b));
    color = mix(color, vec3(.66,.78,1.0), bornWarm * smoothstep(.14,.28,radius));
    life = smoothstep(0.0, ${GALAXY_FLOW.fadeIn}, basePhase)
      * (1.0 - smoothstep(${GALAXY_FLOW.fadeOut}, 1.0, basePhase));
    float revealDistance = travel > 0.0
      ? ${GALAXY_STRUCTURE.armStart} + pow(basePhase, ${GALAXY_FLOW.radialPower}) * ${GALAXY_FLOW.radialSpan} : radius;
    float reveal = 1.0 - smoothstep(uRevealRadius - .035, uRevealRadius + .035, revealDistance);
    float front = exp(-pow((revealDistance - uRevealRadius) / .035, 2.0)) * uFrontGain;
    life *= reveal * (1.0 + front);
    tintMask = aStar.w < 0.0 ? 0.0 : smoothstep(.16, .28, radius);
    if (uRibbonEnabled > .5 && tintMask > 0.0) {
      // A translating field in flow phase, with a half-color offset per arm.
      // At speed 1 its color packets travel with the mean stellar current.
      vCoreTint = ribbonColor((phase - uRibbonPhase) / uRibbonWidth + aPopulation * .125);
    }
  }
  vec2 center = uCenter + (field ? world * uFieldRadius : projectDisk(world) * uRadius);
  vec2 pixel = center + aPosition * aStar.z;
  vec3 screen = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(pixel,1.0);
  gl_Position = vec4(screen.xy,0.0,1.0);
  float pulse = mix(uTwinkleFloor,1.0,.5+.5*sin(uTwinkleTime*(1.0+aStar.w*.1)+aStar.w));
  float twinkle = aStar.w < 0.0 ? 1.0 : pulse;
  if (uNucleusWarmth < 1.0) color = mix(max(color.r, color.b) * vec3(.72, .84, 1.0), color, uNucleusWarmth);
  vColor = vec4(color,aColor.a*twinkle*uBrightness*life);
  vUV = aUV;
  vPointRadius = aStar.z;
  vTintMask = tintMask;
  vVisible = step(aRank,uFraction);
}`;
export const STAR_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUV;
in vec4 vColor;
in float vVisible;
in float vPointRadius;
in float vTintMask;
in vec3 vCoreTint;
uniform float uCoreTintAmount;
out vec4 finalColor;
void main() {
  vec2 uv = vUV * 2.0 - 1.0;
  float r2 = dot(uv,uv);
  if(r2 > 1.0 || vVisible < .5) discard;
  // Keep a readable core at the existing DPR; derivatives soften only its edge.
  float distancePx = length(uv) * vPointRadius;
  float coreRadius = max(.48, vPointRadius * .095);
  float edge = max(fwidth(distancePx) * .5, .10);
  float core = 1.0 - smoothstep(coreRadius - edge, coreRadius + edge, distancePx);
  float glow = exp(-r2 * 24.0) * .07;
  float coreAlpha = min(1.0, vColor.a * 1.45);
  float alpha = core * coreAlpha + (1.0 - core) * glow * vColor.a;
  vec3 color = mix(vColor.rgb,vec3(1.0),core*.65);
  // Tint ordinary/bright arm cores only. Dust, nucleus and field stay original.
  color = mix(color, vCoreTint, uCoreTintAmount * vTintMask * core);
  finalColor = vec4(color*alpha,alpha);
}`;

/** Only the butterfly scene pays for source-star suppression. gl_VertexID preserves
 * the existing geometry layout: each original star owns four indexed vertices. */
// Each arm offers at most 192 eligible source stars. Retired sources can stay
// consumed until their next cycle; only the populated prefix is visited. Pack
// two ID/weight pairs per vec4 to stay below WebGL2's 256 vertex-vector floor.
export const MAX_MORPH_SOURCES = 2 * MORPH_SOURCES_PER_ARM;
export const MORPH_STAR_VERTEX = STAR_VERTEX
  .replace('uniform vec2 uCenter;', `uniform vec4 uMorphSources[${MAX_MORPH_SOURCES / 2}];\nuniform int uMorphCount;\nuniform vec2 uCenter;`)
  .replace('vColor = vec4(color,aColor.a*twinkle*uBrightness*life);', `
  float sourceHide = 0.0;
  float starId = float(gl_VertexID / 4);
  for (int i = 0; i < ${MAX_MORPH_SOURCES / 2}; i++) {
    if (i * 2 >= uMorphCount) break;
    if (abs(starId - uMorphSources[i].x) < .1) sourceHide = max(sourceHide, uMorphSources[i].y);
    if (i * 2 + 1 < uMorphCount && abs(starId - uMorphSources[i].z) < .1) sourceHide = max(sourceHide, uMorphSources[i].w);
  }
  vColor = vec4(color,aColor.a*twinkle*uBrightness*life*(1.0-sourceHide));`);
