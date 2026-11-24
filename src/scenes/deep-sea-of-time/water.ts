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

float softLight(float position, float center, float spread) {
  float distance = (position - center) / spread;
  return exp(-distance * distance);
}

float lightNoise(vec2 position) {
  vec2 cell = floor(position);
  vec2 blend = smoothstep(0., 1., fract(position));
  // Hash the four adjacent lattice points and blend across cell boundaries.
  vec4 corners = fract((dot(cell, vec2(1., 57.)) + vec4(0., 1., 57., 58.)) * .1031);
  corners *= corners + 33.33;
  corners = fract(corners * (corners + corners));
  return mix(mix(corners.x, corners.y, blend.x), mix(corners.z, corners.w, blend.x), blend.y);
}

void main() {
  vec2 p = vPosition;
  float t = uTime;
  float scatter = exp(-(p.y + uDepth * .09) * 3.4);

  // The moving water gently refracts the existing light, less so at depth.
  float shimmer = 0.;
  if (p.y < .58) {
    vec2 lightPosition = p * vec2(5.8, 12.);
    float broad = lightNoise(lightPosition - vec2(.21, .31) * t);
    float fine = lightNoise(lightPosition * 2.15 + vec2(.13, -.37) * t + vec2(8.3, 2.8));
    float fade = exp(-5.5 * p.y) * (1. - smoothstep(.27, .58, p.y));
    shimmer = (mix(broad, fine, .28) - .5) * fade;
  }

  // Broad shafts drift and spread as they reach deeper water.
  float refractedX = p.x + .085 * shimmer;
  float spread = .10 + p.y * .13;
  float leftShaft = softLight(refractedX + p.y * (.25 + .035 * sin(t * .36)),
    .30 + .13 * sin(t * .47), spread);
  float rightShaft = softLight(refractedX + p.y * (.36 + .05 * sin(t * .28 + 2.)),
    .79 + .13 * sin(t * .39 + 1.2), spread * 1.53);
  float shafts = leftShaft * (.58 + .13 * sin(t * .57)) + rightShaft * .63;

  // Light filtering down from the surface separates the cyan shallows from the blue depths.
  vec3 ambient = mix(vec3(.009, .035, .100), vec3(.027, .244, .372), scatter);
  vec3 transmitted = vec3(.017, .24, .31) * shafts * (.12 + .88 * scatter);
  // The same shafts spread into diffuse light lower in the water column.
  float deepLight = softLight(p.y, .68, .37) * (.20 + .80 * shafts);
  transmitted += vec3(.013, .040, .089) * deepLight;

  vec3 color = ambient + transmitted * (1. + .32 * shimmer);
  color *= mix(1., .68, uDepth * smoothstep(.08, .96, p.y));

  float leftInWater = 1.;
  if (uRetreat > 0.) {
    float edge = .024 * sin(5.4 * p.x + .31 * t)
      + .011 * sin(13. * p.x - .23 * t + 1.5);
    float feather = .15 + .025 * sin(8. * p.x - .21 * t);
    float tide = p.y - mix(-.25, 1.24, uRetreat) + edge;
    leftInWater = smoothstep(-feather - .04, feather - .03, tide);
  }
  float opacity = uWater * leftInWater;
  finalColor = vec4(color * opacity, opacity);
}`;

export function createWater(context: SceneContext) {
  const geometry = new MeshGeometry({
    positions: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });
  const uniforms = new UniformGroup({
    uWater: { type: 'f32', value: 0 },
    uDepth: { type: 'f32', value: 0 },
    uRetreat: { type: 'f32', value: 0 },
    uTime: { type: 'f32', value: 0 },
  });
  const shader = Shader.from({ gl: { vertex, fragment }, resources: { uniforms } });
  const view = new Mesh({ geometry, shader, eventMode: 'none' });
  context.own({ dispose() { geometry.destroy(true); shader.destroy(); } });
  return {
    view,
    update(viewport: Viewport, water: number, depth: number, retreat: number, time: number) {
      view.visible = water > 0 && retreat < 1;
      if (!view.visible) return;
      view.scale.set(viewport.width, viewport.height);
      Object.assign(uniforms.uniforms, { uWater: water, uDepth: depth, uRetreat: retreat, uTime: time });
    },
  };
}
