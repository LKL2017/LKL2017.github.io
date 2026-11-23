import { Mesh, MeshGeometry, Shader, UniformGroup } from 'pixi.js';
import type { SceneContext, Viewport } from '../../engine/contracts.ts';

const diamondAngle = -.78;
const extent = 2.45;
const vertex = `#version 300 es
precision highp float;
in vec2 aPosition;
out vec2 vPoint;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  vPoint = aPosition;
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.)).xy, 0., 1.);
}`;

const fragment = `#version 300 es
precision highp float;
in vec2 vPoint;
out vec4 finalColor;
uniform float uEmber;
uniform float uDiamondLight;
uniform float uCorona;
uniform float uUncover;
uniform float uTime;
uniform vec2 uDiamond;

vec2 hash2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 w = f * f * (3. - 2. * f);
  return mix(mix(hash2(i).x, hash2(i + vec2(1., 0.)).x, w.x),
    mix(hash2(i + vec2(0., 1.)).x, hash2(i + 1.).x, w.x), w.y);
}

float lunarEdge(vec2 p) {
  float a = atan(p.y, p.x + .000001);
  float relief = .004 * sin(a * 17. + .4) + .003 * cos(a * 29. - .8);
  vec3 valley = (vec3(a) - vec3(-.29, -.10, .13)) * vec3(24., 36., 25.);
  float valleys = dot(exp(-valley * valley), vec3(.022, .023, .020));
  return length(p) - (1.031 + relief - valleys);
}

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
  float inner = .31 * exp(-dr * 17.) * (.56 + .44 * detail);
  float streamer = .46 * reach * detail * exp(-dr * (6.8 - 3.6 * reach));
  float fringe = (.25 + .75 * pow(.5 + .5 * cos(angle * 7. + .5), 3.))
    * .17 * exp(-abs(distance - .030) * 86.);
  float taper = 1. - smoothstep(.70, 1.35, dr);
  return smoothstep(-aa, .034, distance) * taper *
    (vec3(.91, .95, 1.) * (inner + streamer) + vec3(1., .72, .52) * fringe);
}

float granulation(vec2 p, float footprint) {
  vec2 cell = floor(p), local = fract(p);
  float nearest = 4., second = 4.;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 neighbor = vec2(float(x), float(y));
      vec2 offset = hash2(cell + neighbor);
      vec2 center = .16 + offset * .68 + .075 * sin(uTime * vec2(.62, .47) + offset * 6.283);
      vec2 delta = neighbor + center - local;
      float dist = dot(delta, delta);
      second = min(second, max(dist, nearest));
      nearest = min(nearest, dist);
    }
  }
  float grain = smoothstep(.002, .28 + footprint * .12, second - nearest);
  return mix(grain, .58, smoothstep(.31, .95, footprint));
}

vec3 photosphere(vec2 p, float mu, float footprint) {
  vec2 sphere = vec2(atan(p.x, max(mu, .0001)), asin(clamp(p.y, -.999, .999)));
  vec2 cells = sphere * vec2(18., 20.);
  vec2 warp = vec2(noise(cells * .63 + 7.2), noise(cells * .56 - 14.1)) * .86;
  float grain = granulation(cells + warp, footprint);
  float large = noise(sphere * 5.2 + vec2(.5, 1.));
  float fine = noise(cells * 1.85);
  float texture = .76 + mix(.09, .18, fine) * grain + .16 * large + .055 * fine;
  float limb = .38 + .62 * pow(mu, .72);
  vec3 tint = mix(vec3(1., .57, .29), vec3(1., .936, .76), pow(mu, .63));
  return tint * limb * texture;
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
    finalColor = vec4(color, max(max(color.r, color.g), color.b));
    return;
  }

  vec2 moon = vec2(-2.24, .28) * uUncover;
  float lunarDistance = lunarEdge(p - moon);
  float facing = mix(smoothstep(-aa, aa, lunarDistance), 1., smoothstep(.86, 1., uUncover));
  float pastContact = step(.0001, uUncover);
  float silhouette = smoothstep(0., .25, max(uCorona, uDiamondLight)) * (1. - smoothstep(.42, .76, uUncover));
  float moonCover = (1. - facing) * silhouette * (1. - smoothstep(1.62, 2.12, r));
  if (uCorona > .001 && dr > -.06) {
    light += uCorona * facing * coronaLight(p / max(r, .001), dr, aa);
  }
  if (pastContact > .5 && dr < aa) {
    float mu = sqrt(max(0., 1. - r*r));
    float footprint = aa * 21. / max(mu, .15);
    if (facing > .001) light += photosphere(p, mu, footprint) * disk * facing;
    // Illuminate just the tiny gaps between the backlit lunar valleys at contact.
    float touch = (1. - smoothstep(.011, .062, uUncover)) * smoothstep(.001, .009, uUncover);
    float bead = exp(-abs(dr) * 83. - abs(lunarDistance) * 63.);
    light += vec3(1., .83, .61) * bead * touch * disk * facing * .96;
  }
  if (dr > -.01) {
    float haze = .145 * exp(-max(dr, 0.) * 17.) * smoothstep(.11, .83, uUncover);
    light += vec3(1., .56, .24) * haze * facing;
  }
  vec3 color = min(light, vec3(1.));
  float surfaceCover = disk * facing * pastContact;
  float cover = max(moonCover, surfaceCover);
  finalColor = vec4(color, max(cover, max(max(color.r, color.g), color.b)));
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
  return {
    ember: 1 - easedRange(q, .10, .30),
    diamond: easedRange(q, .04, .14) * (1 - easedRange(q, .17, .30)),
    corona: easedRange(q, .06, .30) * (1 - easedRange(q, .68, .98)),
    uncover: .017 * easedRange(q, .65, .765) + .983 * easedRange(q, .756, 1),
  };
}

export function createSolarLight(context: SceneContext) {
  const uniforms = new UniformGroup({
    uEmber: { value: 0, type: 'f32' },
    uDiamondLight: { value: 0, type: 'f32' },
    uCorona: { value: 0, type: 'f32' },
    uUncover: { value: 0, type: 'f32' },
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
    update(layout: ReturnType<typeof solarLayout>, pose: EclipsePose, time: number) {
      view.visible = pose.ember > .0001 || pose.diamond > .0001 || pose.corona > .0001 || pose.uncover > .0001;
      view.position.set(layout.x, layout.y);
      view.scale.set(layout.radius);
      Object.assign(uniforms.uniforms, {
        uEmber: pose.ember, uDiamondLight: pose.diamond, uCorona: pose.corona, uUncover: pose.uncover, uTime: time,
      });
    },
  };
}
