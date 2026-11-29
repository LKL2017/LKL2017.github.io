import { Mesh, MeshGeometry, Shader, UniformGroup } from 'pixi.js';
import type { SceneContext, Viewport } from '../../engine/contracts.ts';

const diamondAngle = -.78;
export const lunarGeometry = `
const vec3 valleyAngles = vec3(-.26, -.065, .17);

vec2 moonCenter(float uncover) {
  return vec2(-2.24, .28) * uncover;
}

float lunarEdge(vec2 p) {
  float a = atan(p.y, p.x + .000001);
  float relief = .0015 * sin(a * 17. + .4) + .001 * cos(a * 29. - .8);
  vec3 valley = (vec3(a) - valleyAngles) * vec3(45., 56., 47.);
  float valleys = dot(exp(-valley * valley), vec3(.015, .024, .018));
  return length(p) - (1.031 + relief - valleys);
}

vec2 onSolarRim(float angle) {
  return vec2(cos(angle), sin(angle));
}`;
const vertex = `#version 300 es
precision highp float;
in vec2 aPosition;
out vec2 vPoint;
flat out vec3 vBeads;
uniform float uUncover;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
${lunarGeometry}

float beadAperture(float angle, vec2 moon) {
  float gap = lunarEdge(onSolarRim(angle) * .998 - moon);
  return smoothstep(0., .008, gap);
}

void main() {
  vPoint = aPosition;
  vec2 moon = moonCenter(uUncover);
  float fade = 1. - smoothstep(.014, .050, uUncover);
  vBeads = fade * vec3(beadAperture(valleyAngles.x, moon),
    beadAperture(valleyAngles.y, moon), beadAperture(valleyAngles.z, moon));
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.)).xy, 0., 1.);
}`;

const fragment = `#version 300 es
precision highp float;
in vec2 vPoint;
flat in vec3 vBeads;
out vec4 finalColor;
uniform float uEmber;
uniform float uDiamondLight;
uniform float uCorona;
uniform float uUncover;
uniform float uPresentation;
uniform float uOpacity;
uniform float uCooling;
uniform float uTime;
uniform vec2 uDiamond;
${lunarGeometry}

vec3 coronaLight(vec2 direction, float distance, float aa) {
  float angle = atan(direction.y, direction.x + .000001);
  float dr = max(0., distance);
  vec3 fans = pow(max(vec3(0.), vec3(
    dot(direction, vec2(-.84, -.54)),
    dot(direction, vec2(.95, .31)),
    dot(direction, vec2(-.36, .93))
  )), vec3(13., 19., 26.));
  vec3 fluctuation = .86 + .16 * sin(vec3(.84, 1.13, .73) * uTime + vec3(.2, 2.5, 4.1));
  float reach = min(1., dot(fans * fluctuation, vec3(1., .8, .66)));
  float curve = angle + .105 * sin(angle * 4. + dr * 3.5) * dr;
  float sway = .72 * sin(angle * 4. + uTime * 1.25) * smoothstep(.03, .38, dr);
  float threads = pow(.5 + .5 * sin(curve * 54. + 2.6 * sin(curve * 11.) + dr * 8. + sway), 2.7);
  float detail = .56 + .44 * threads;
  float inner = .40 * exp(-dr * 13.) * (.56 + .44 * detail);
  float streamer = .55 * reach * detail * exp(-dr * (5.7 - 3.0 * reach));
  float fringe = (.25 + .75 * pow(.5 + .5 * cos(angle * 7. + .5), 3.))
    * .19 * exp(-abs(distance - .030) * 82.);
  // Two delicate chromosphere rose-coral prominences arching softly off the lunar limb.
  float p1 = exp(-pow(angle - 2.34, 2.) * 42.) * exp(-abs(distance - .048) * 34.) * (.82 + .18 * sin(uTime * 1.4 + 1.1));
  float p2 = exp(-pow(angle + .38, 2.) * 54.) * exp(-abs(distance - .038) * 40.) * (.80 + .20 * cos(uTime * 1.15 + 2.4));
  float prominences = (p1 * .52 + p2 * .44) * smoothstep(-.01, .025, distance);
  float veil = .20 * exp(-dr * 2.1);
  float taper = 1. - smoothstep(1.00, 1.92, dr);
  return smoothstep(-aa, .040, distance) * taper *
    (vec3(.90, .94, 1.) * (inner + streamer + veil)
      + vec3(1., .72, .52) * fringe
      + vec3(1., .42, .48) * prominences);
}

float beadScatter(vec2 p, float angle) {
  vec2 offset = p - onSolarRim(angle);
  float d2 = dot(offset, offset);
  return .88 * exp(-d2 * 6100.) + .35 * exp(-d2 * 240.) + .15 * exp(-d2 * 38.);
}

vec3 photosphereScatter(vec2 direction, float dr, vec2 moon, float reveal, float crest, float settled) {
  float gap = uUncover >= .98 ? .18 : lunarEdge(direction - moon);
  float aperture = smoothstep(.002, .10, gap);
  float softAperture = mix(aperture, smoothstep(-.036, .13, gap), smoothstep(.045, .22, uUncover));
  float outside = max(dr, 0.);
  float inside = max(-dr, 0.);
  float spill = .72 * smoothstep(.35, .92, uUncover) * smoothstep(.08, .54, outside);
  float farAperture = mix(softAperture, 1., spill);
  float breath = .035 * settled * sin(uTime * .82);
  float spread = 1. + .23 * reveal + .22 * crest + breath;
  float angle = atan(direction.y, direction.x + .000001);
  float facets = .44 + .56 * pow(.5 + .5 * sin(angle * 55. + 2.4 * cos(angle * 9.)), 5.);
  float rim = mix(.26, .19 * facets, smoothstep(.04, .43, uUncover)) * exp(-abs(dr) * 58.);
  float nearHalo = (.18 + .11 * crest) * exp(-outside * 7.4 / spread - inside * 28.);
  float arcLift = .09 * (1. - smoothstep(.18, .74, uUncover));
  float farHalo = (.25 + arcLift + .085 * reveal + .13 * crest) * exp(-outside * 2.45 / spread - inside * 30.);
  float taper = 1. - smoothstep(1.06, 2.10, outside);
  return taper * (vec3(1., .86, .65) * aperture * (rim + nearHalo)
    + vec3(1., .67, .36) * farAperture * farHalo);
}

void main() {
  vec2 p = vPoint;
  float r = length(p);
  float dr = r - 1.;
  float aa = max(fwidth(r) * .63, .003);
  float disk = 1. - smoothstep(-aa, aa, dr);
  vec2 fromDiamond = p - uDiamond;
  float d2 = dot(fromDiamond, fromDiamond);
  vec3 light = vec3(1., .63, .27) * uEmber * (.47 * exp(-d2 * 132.) + .85 * exp(-d2 * 4000.));
  if (uDiamondLight > .001) {
    float beam = exp(-abs(fromDiamond.y) * 167. - abs(fromDiamond.x) * 8.)
      + .65 * exp(-abs(fromDiamond.x) * 172. - abs(fromDiamond.y) * 11.);
    light += vec3(1., .87, .68) * uDiamondLight * (.36 * beam + .31 * exp(-d2 * 47.) + .91 * exp(-d2 * 970.));
  }
  if (uCorona < .001 && uUncover < .0001) {
    vec3 color = min(light, vec3(1.));
    finalColor = vec4(color, max(max(color.r, color.g), color.b)) * uOpacity;
    return;
  }

  vec2 moon = moonCenter(uUncover);
  vec2 direction = p / max(r, .001);
  float lunarDistance = lunarEdge(p - moon);
  float facing = smoothstep(-aa, aa, lunarDistance);
  float pastContact = step(.0001, uUncover);
  float silhouette = max(smoothstep(0., .25, max(uCorona, uDiamondLight)), pastContact)
    * (1. - smoothstep(.84, 1., uUncover));
  float moonCover = (1. - facing) * silhouette * (1. - smoothstep(1.62, 2.25, r));
  float reveal = smoothstep(0., .62, uPresentation);
  float settled = smoothstep(.62, 1., uPresentation);
  float crest = reveal * (1. - settled);
  if (uCorona > .001 && dr > -.06) {
    light += uCorona * facing * coronaLight(direction, dr, aa);
  }
  if (pastContact > .5 && dr < aa) {
    float depth = sqrt(max(0., 1. - r * r));
    vec2 fromCore = p - vec2(.22, -.18);
    float core = exp(-dot(fromCore, fromCore) * 3.6);
    float limbHeat = exp(-depth * 3.8) * .045;
    float body = .028 + depth * (.062 + core * (.135 + .07 * crest)) + limbHeat;
    light += vec3(1., .46, .15) * body * disk * facing;
  }
  if (uUncover > .004 && dr > -.40) {
    light += photosphereScatter(direction, dr, moon, reveal, crest, settled);
    if (uUncover < .050) {
      float beads = dot(vBeads, vec3(beadScatter(p, valleyAngles.x),
        beadScatter(p, valleyAngles.y), beadScatter(p, valleyAngles.z)));
      light += vec3(1., .93, .79) * beads;
    }
  }
  float dither = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
  vec3 cooled = mix(light, vec3(.27, .49, .95) * light.r, uCooling);
  vec3 color = max(vec3(0.), min(cooled, vec3(1.)) + dither * step(.005, max(cooled.r, cooled.b)));
  float surfaceCover = disk * facing * pastContact;
  float cover = max(moonCover, surfaceCover);
  finalColor = vec4(color, max(cover, max(max(color.r, color.g), color.b))) * uOpacity;
}`;

export function easedRange(value: number, start: number, end: number) {
  const x = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return x * x * (3 - 2 * x);
}

export function solarLayout({ width, height, mobile }: Viewport) {
  return { x: width * .5, y: height * (mobile ? .537 : .544), radius: Math.min(width, height) * .089 };
}

export interface EclipsePose {
  ember: number;
  diamond: number;
  corona: number;
  uncover: number;
}

export function sampleEclipse(q: number): EclipsePose {
  // One continuous path through grazing contact and into full clearance.
  const t = Math.max(0, Math.min(1, (q - .64) / .36));
  const uncover = t ** 4 * (5 - 4 * t);
  return {
    ember: 1 - easedRange(q, .10, .30),
    diamond: easedRange(q, .04, .14) * (1 - easedRange(q, .17, .30)),
    corona: easedRange(q, .06, .30) * (1 - easedRange(uncover, .018, .62)),
    uncover,
  };
}

export function createSolarLight(context: SceneContext, extent = 2.45) {
  const uniforms = new UniformGroup({
    uEmber: { value: 0, type: 'f32' },
    uDiamondLight: { value: 0, type: 'f32' },
    uCorona: { value: 0, type: 'f32' },
    uUncover: { value: 0, type: 'f32' },
    uPresentation: { value: 0, type: 'f32' },
    uOpacity: { value: 1, type: 'f32' },
    uCooling: { value: 0, type: 'f32' },
    uTime: { value: 0, type: 'f32' },
    uDiamond: { value: new Float32Array([Math.cos(diamondAngle), Math.sin(diamondAngle)]), type: 'vec2<f32>' },
  });
  const geometry = new MeshGeometry({
    positions: new Float32Array([-extent, -extent, extent, -extent, extent, extent, -extent, extent]),
    uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });
  const shader = Shader.from({ gl: { vertex, fragment }, resources: { uniforms } });
  context.own({ dispose() { geometry.destroy(true); shader.destroy(); } });
  const view = new Mesh({ geometry, shader, eventMode: 'none' });
  return {
    view,
    update(layout: ReturnType<typeof solarLayout>, pose: EclipsePose, time: number, presentation = 0, opacity = 1, cooling = 0) {
      view.visible = opacity > 0
        && (pose.ember > .0001 || pose.diamond > .0001 || pose.corona > .0001 || pose.uncover > .0001);
      view.position.set(layout.x, layout.y);
      view.scale.set(layout.radius);
      Object.assign(uniforms.uniforms, {
        uEmber: pose.ember, uDiamondLight: pose.diamond, uCorona: pose.corona, uUncover: pose.uncover,
        uPresentation: presentation, uOpacity: opacity, uCooling: cooling, uTime: time,
      });
    },
  };
}
