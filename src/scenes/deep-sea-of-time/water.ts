import { Mesh, MeshGeometry, Shader, UniformGroup } from 'pixi.js';
import type { SceneContext, Viewport } from '../../engine/contracts.ts';

const vertex = `#version 300 es
in vec2 aPosition;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
out vec2 vPosition;
void main() {
  vPosition = aPosition;
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix
    * vec3(aPosition, 1.)).xy, 0., 1.);
}`;

const fragment = `#version 300 es
precision highp float;
in vec2 vPosition;
out vec4 finalColor;
uniform float uWater;
uniform float uDepth;
uniform float uRetreat;
uniform float uTime;
uniform vec2 uStarPos;
uniform float uStarLight;
uniform float uAspect;

float softLight(float position, float center, float spread) {
  float distance = (position - center) / spread;
  return exp(-distance * distance);
}

float lightNoise(vec2 position) {
  vec2 cell = floor(position);
  vec2 blend = smoothstep(0., 1., fract(position));
  vec4 corners = fract((dot(cell, vec2(1., 57.)) + vec4(0., 1., 57., 58.)) * .1031);
  corners *= corners + 33.33;
  corners = fract(corners * (corners + corners));
  return mix(mix(corners.x, corners.y, blend.x), mix(corners.z, corners.w, blend.x), blend.y);
}

// Dual-wave interference approximates fine liquid water-surface caustics near the upper water column.
float caustics(vec2 p, float time) {
  vec2 q = vec2(p.x * uAspect * 5.4, p.y * 7.6);
  float w1 = sin(q.x * 2.2 + q.y * 1.5 - time * .76 + sin(q.y * 2.9 + time * .48));
  float w2 = sin(q.x * 3.1 - q.y * 2.0 + time * .62 + cos(q.x * 2.5 - time * .53));
  float w3 = sin((q.x + q.y) * 1.9 + time * .41);
  float crest = 1. - abs(w1 * .52 + w2 * .48);
  return pow(clamp(crest, 0., 1.), 5.2) * (.65 + .35 * w3);
}

vec3 surfaceLight(vec2 p, float shimmer, float time) {
  float sourceX = .53 + .034 * sin(.26 * time);
  float sourceDistance = p.x - sourceX;
  float entryGlow = softLight(sourceDistance + .032 * shimmer, 0., .24) * exp(-13.5 * p.y);

  // A broad opening feeds rays that separate and widen as they travel down.
  float spread = 1. + 1.65 * p.y;
  float fanX = (sourceDistance + .049 * shimmer + .08 * p.y) / spread;
  float left = softLight(fanX, -.147 + .008 * sin(.44 * time), .032);
  float center = softLight(fanX, -.052 + .006 * sin(.52 * time + 1.8), .022);
  float right = softLight(fanX, .020 + .008 * sin(.38 * time + .6), .030);
  float outer = softLight(fanX, .137 + .005 * sin(.43 * time + 3.1), .023);
  float rays = left * (.48 + .07 * sin(.63 * time + .8))
    + center * (.68 + .08 * sin(.51 * time + 2.))
    + right * (.52 + .07 * sin(.57 * time + 3.))
    + outer * (.31 + .05 * sin(.47 * time));
  float attenuation = exp(-3.1 * p.y) / spread;

  // Delicate upper-water caustic ribbons concentrated inside the sunlit fan.
  float causticFade = exp(-5.6 * p.y) * (1. - smoothstep(.24, .54, p.y));
  float causticNet = caustics(p + vec2(.04 * shimmer, 0.), time) * causticFade * (.38 + .85 * rays + .70 * entryGlow);

  vec3 light = vec3(.065, .185, .230) * entryGlow
    + vec3(.032, .268, .355) * rays * attenuation
    + vec3(.14, .44, .54) * causticNet * .26;
  return light * (1. - smoothstep(.36, .74, p.y));
}

void main() {
  vec2 p = vPosition;
  float t = uTime;
  float scatter = exp(-(p.y + uDepth * .09) * 3.2);

  // Moving water gently refracts the light, calming with depth.
  float shimmer = 0.;
  if (p.y < .62) {
    vec2 lightPosition = p * vec2(5.8, 12.);
    float broad = lightNoise(lightPosition - vec2(.21, .31) * t);
    float fine = lightNoise(lightPosition * 2.15 + vec2(.13, -.37) * t + vec2(8.3, 2.8));
    float fade = exp(-5.2 * p.y) * (1. - smoothstep(.29, .62, p.y));
    shimmer = (mix(broad, fine, .28) - .5) * fade;
  }

  // Broad volumetric shafts drift and spread into deeper water.
  float refractedX = p.x + .085 * shimmer;
  float spread = .10 + p.y * .13;
  float leftShaft = softLight(refractedX + p.y * (.25 + .035 * sin(t * .36)),
    .30 + .13 * sin(t * .47), spread);
  float rightShaft = softLight(refractedX + p.y * (.36 + .05 * sin(t * .28 + 2.)),
    .79 + .13 * sin(t * .39 + 1.2), spread * 1.53);
  float shafts = leftShaft * (.60 + .14 * sin(t * .57)) + rightShaft * .64;

  // Deep abyssal palette: luminous cyan-teal shallows descending into velvety sapphire-indigo depths.
  vec3 abyss = mix(vec3(.007, .024, .078), vec3(.012, .036, .106), smoothstep(1., .35, p.y));
  vec3 ambient = mix(abyss, vec3(.032, .258, .392), scatter);
  float diffuse = (.12 + .88 * scatter) * mix(.72, 1., smoothstep(0., .36, p.y));
  vec3 transmitted = vec3(.022, .255, .335) * shafts * diffuse;

  // Soft volumetric glow lower in the water column.
  float deepLight = softLight(p.y, .66, .37) * (.22 + .78 * shafts);
  transmitted += vec3(.015, .048, .112) * deepLight;
  if (p.y < .74) {
    transmitted += surfaceLight(p, shimmer, t);
  }

  vec3 color = ambient + transmitted * (1. + .34 * shimmer);
  color *= mix(1., .69, uDepth * smoothstep(.08, .96, p.y));

  // Volumetric underwater light scatter cast by the submerged Moravian star.
  if (uStarLight > .004) {
    vec2 fromStar = vec2((p.x - uStarPos.x) * uAspect, p.y - uStarPos.y);
    float d2 = dot(fromStar, fromStar);
    float starBreath = .91 + .09 * cos(t * 1.34);
    float innerScatter = exp(-d2 * 44.) * .30;
    float midScatter = exp(-d2 * 10.5) * .16;
    float wideMist = exp(-d2 * 3.2) * .055;
    float starRipple = .90 + .10 * sin(sqrt(d2) * 28. - t * 1.8);
    vec3 starGlow = (vec3(.24, .62, 1.) * innerScatter + vec3(.09, .33, .82) * midScatter + vec3(.05, .18, .48) * wideMist)
      * starBreath * starRipple * uStarLight;
    color += starGlow;
  }

  float leftInWater = 1.;
  float tideRim = 0.;
  if (uRetreat > 0.) {
    float edge = .024 * sin(5.4 * p.x + .31 * t)
      + .011 * sin(13. * p.x - .23 * t + 1.5);
    float feather = .15 + .025 * sin(8. * p.x - .21 * t);
    float tide = p.y - mix(-.25, 1.24, uRetreat) + edge;
    leftInWater = smoothstep(-feather - .04, feather - .03, tide);
    // Delicate shimmering starlight waterline gliding along the retreating tide edge.
    float rimFade = smoothstep(0., .10, uRetreat) * (1. - smoothstep(.86, 1., uRetreat));
    float sparkle = .70 + .30 * sin(p.x * 29. - t * 2.2 + sin(p.x * 13. + t * .95));
    tideRim = exp(-pow((tide - .012) / .028, 2.)) * rimFade * sparkle;
  }

  color += vec3(.28, .66, .88) * tideRim * .24;

  // Subtle filmic shoulder + micro-dither removes dark-blue gradient banding.
  float dither = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
  color = max(vec3(0.), (1. - exp(-color * 1.18)) + dither);

  float opacity = clamp(uWater * max(leftInWater, tideRim * .45), 0., 1.);
  finalColor = vec4(color * opacity, opacity);
}`;

export function createWater(context: SceneContext) {
  const geometry = new MeshGeometry({
    positions: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });
  const starPos = new Float32Array([.5, .54]);
  const uniforms = new UniformGroup({
    uWater: { type: 'f32', value: 0 },
    uDepth: { type: 'f32', value: 0 },
    uRetreat: { type: 'f32', value: 0 },
    uTime: { type: 'f32', value: 0 },
    uStarPos: { type: 'vec2<f32>', value: starPos },
    uStarLight: { type: 'f32', value: 0 },
    uAspect: { type: 'f32', value: 1.6 },
  });
  const shader = Shader.from({ gl: { vertex, fragment }, resources: { uniforms } });
  const view = new Mesh({ geometry, shader, eventMode: 'none' });
  context.own({ dispose() { geometry.destroy(true); shader.destroy(); } });
  return {
    view,
    update(
      viewport: Viewport,
      water: number,
      depth: number,
      retreat: number,
      time: number,
      starX = viewport.width * .5,
      starY = viewport.height * .54,
      starLight = 0,
    ) {
      view.visible = water > 0 && retreat < 1;
      if (!view.visible) return;
      view.scale.set(viewport.width, viewport.height);
      starPos[0] = starX / Math.max(1, viewport.width);
      starPos[1] = starY / Math.max(1, viewport.height);
      Object.assign(uniforms.uniforms, {
        uWater: water,
        uDepth: depth,
        uRetreat: retreat,
        uTime: time,
        uStarLight: starLight,
        uAspect: viewport.width / Math.max(1, viewport.height),
      });
    },
  };
}
