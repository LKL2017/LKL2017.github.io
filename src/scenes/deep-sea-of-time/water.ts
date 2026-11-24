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

void main() {
  vec2 p = vPosition;
  float t = uTime;
  float scatter = exp(-(p.y + uDepth * .09) * 3.4);

  // Broad shafts drift and spread as they reach deeper water.
  float spread = .10 + p.y * .13;
  float leftShaft = softLight(p.x + p.y * (.25 + .035 * sin(t * .36)),
    .30 + .13 * sin(t * .47), spread);
  float rightShaft = softLight(p.x + p.y * (.36 + .05 * sin(t * .28 + 2.)),
    .79 + .13 * sin(t * .39 + 1.2), spread * 1.53);
  float shafts = leftShaft * (.58 + .13 * sin(t * .57)) + rightShaft * .63;

  float deepLight = softLight(p.x, .43 + .27 * sin(t * .36 - .6), .28)
    * softLight(p.y, .67 + .11 * sin(t * .29 + 1.3), .36);

  // Light filtering down from the surface separates the cyan shallows from the blue depths.
  vec3 color = mix(vec3(.009, .035, .100), vec3(.027, .244, .372), scatter);
  color += vec3(.017, .24, .31) * shafts * (.12 + .88 * scatter);
  color += vec3(.013, .040, .089) * deepLight;
  color *= mix(1., .68, uDepth * smoothstep(.08, .96, p.y));

  // The shallow light ripples flatten towards the top and dissolve with depth.
  float wave = p.y * 87. + 1.45 * sin(p.x * 9.5 + t * .56) + .6 * sin(p.x * 23. - t * .41);
  float ripple = smoothstep(.18, .96, sin(wave - t * .62));
  color += vec3(.029, .119, .137) * ripple * exp(-p.y * 17.) * (.30 + shafts);

  float tide = p.y - mix(-.25, 1.24, uRetreat) + .022 * sin(p.x * 6. + t * .4);
  float leftInWater = smoothstep(-.19, .13, tide);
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
