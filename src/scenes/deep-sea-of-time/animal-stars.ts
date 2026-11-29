import { Buffer, BufferUsage, Geometry, Mesh, Rectangle, Shader, UniformGroup } from 'pixi.js';
import type { SceneContext, Viewport } from '../../engine/contracts.ts';

const vertex = `#version 300 es
precision highp float;
in vec2 aCorner;
in vec4 aPoint;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform vec2 uViewport;
uniform float uTime;
out vec2 vCorner;
out float vLight;
out float vCaustic;

float softBeam(float x, float center, float spread) {
  float d = (x - center) / spread;
  return exp(-d * d);
}

void main() {
  vec2 p = aPoint.xy / uViewport;
  // Synchronize aquatic caustic brightening with the overhead light shafts in water.ts.
  float sourceX = .53 + .034 * sin(.26 * uTime);
  float spread = 1. + 1.65 * p.y;
  float fanX = (p.x - sourceX + .08 * p.y) / spread;
  float rays = softBeam(fanX, -.147 + .008 * sin(.44 * uTime), .038) * .55
    + softBeam(fanX, -.052 + .006 * sin(.52 * uTime + 1.8), .030) * .85
    + softBeam(fanX, .020 + .008 * sin(.38 * uTime + .6), .036) * .65
    + softBeam(fanX, .137 + .005 * sin(.43 * uTime + 3.1), .030) * .42;
  float rayMask = rays * exp(-2.2 * p.y) * (1. - smoothstep(.35, .75, p.y));
  float ripple = .78 + .22 * sin(p.x * 15. + p.y * 12. - uTime * 1.15);

  vCaustic = clamp(rayMask * 1.15, 0., 1.);
  vLight = aPoint.w * (ripple + rayMask * .72);
  vCorner = aCorner;
  vec2 position = aPoint.xy + aCorner * aPoint.z * 3.1;
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix
    * vec3(position, 1.)).xy, 0., 1.);
}`;

const fragment = `#version 300 es
precision highp float;
in vec2 vCorner;
in float vLight;
in float vCaustic;
uniform vec3 uTint;
out vec4 finalColor;
void main() {
  float r = length(vCorner);
  if (r > 1. || vLight < .003) discard;
  float edge = max(fwidth(r) * .55, .045);
  float core = 1. - smoothstep(.24 - edge, .24 + edge, r);
  float halo = exp(-r * r * 5.2) * .44 * (1. - smoothstep(.70, 1., r));
  float energy = vLight * (core * .92 + halo);
  vec3 causticTint = mix(uTint, vec3(.58, .94, 1.), vCaustic * .55);
  vec3 tint = mix(causticTint, vec3(.90, .98, 1.), core * (.62 + .24 * vCaustic));
  vec3 mapped = 1. - exp(-tint * energy * 1.35);
  finalColor = vec4(mapped, clamp(energy, 0., 1.));
}`;

// A bounded collection of optical star-point quads shared by the whale, fish schools, and ocean motes.
export function createAnimalStars(context: SceneContext, capacity: number, tint: [number, number, number]) {
  const points = new Float32Array(capacity * 16);
  const corners = new Float32Array(capacity * 8);
  const indices = new Uint16Array(capacity * 6);
  for (let i = 0; i < capacity; i++) {
    corners.set([-1, -1, 1, -1, 1, 1, -1, 1], i * 8);
    const v = i * 4;
    indices.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
  }
  const buffer = new Buffer({ data: points, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
  const geometry = new Geometry({
    attributes: {
      aCorner: { buffer: corners, format: 'float32x2' },
      aPoint: { buffer, format: 'float32x4' },
    },
    indexBuffer: indices,
  });
  const resolution = new Float32Array(2);
  const uniforms = new UniformGroup({
    uTint: { type: 'vec3<f32>', value: new Float32Array(tint) },
    uViewport: { type: 'vec2<f32>', value: resolution },
    uTime: { type: 'f32', value: 0 },
  });
  const shader = Shader.from({ gl: { vertex, fragment }, resources: { uniforms } });
  const view = new Mesh({ geometry, shader, blendMode: 'add', eventMode: 'none' });
  context.own({ dispose() { geometry.destroy(true); shader.destroy(); } });
  let cursor = 0;
  return {
    view,
    begin() { cursor = 0; },
    dot(x: number, y: number, radius: number, light: number) {
      if (light <= .003 || cursor >= capacity * 16) return;
      for (let corner = 0; corner < 4; corner++) {
        points[cursor++] = x;
        points[cursor++] = y;
        points[cursor++] = radius;
        points[cursor++] = light;
      }
    },
    end(viewport: Viewport, time: number) {
      view.visible = cursor > 0;
      if (!view.visible) return;
      view.boundsArea = new Rectangle(0, 0, viewport.width, viewport.height);
      geometry.indexCount = cursor / 16 * 6;
      buffer.update(cursor * Float32Array.BYTES_PER_ELEMENT);
      resolution[0] = viewport.width;
      resolution[1] = viewport.height;
      uniforms.uniforms.uTime = time;
    },
  };
}
