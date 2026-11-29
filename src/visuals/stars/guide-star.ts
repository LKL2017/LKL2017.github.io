import { Mesh, MeshGeometry, Shader, UniformGroup } from 'pixi.js';
import type { SceneContext, Viewport } from '../../engine/contracts.ts';

const VERTEX = `#version 300 es
precision highp float;
in vec2 aPosition;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

void main() {
  vUV = aPosition;
  vec3 screen = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition * 34., 1.);
  gl_Position = vec4(screen.xy, 0., 1.);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 finalColor;
uniform float uAlpha;

void main() {
  if (uAlpha < .004) discard;
  vec2 p = vUV;
  float r = length(p);
  if (r > 1.) discard;

  // Three-tier optical starlight: blazing core, sapphire inner halo, wide moonlight bloom.
  float core = exp(-r * r * 195.) * 1.55;
  float inner = exp(-r * r * 28.) * .52;
  float bloom = exp(-r * r * 5.2) * .20 * (1. - smoothstep(.58, 1., r));

  // Crisp optical 4-point diffraction rays + whisper-faint diagonal micro-spikes.
  vec2 a = abs(p);
  float vRay = exp(-(a.x * 36. + a.y * 3.1));
  float hRay = exp(-(a.y * 36. + a.x * 3.8));
  vec2 d = abs(vec2(p.x + p.y, p.x - p.y) * .7071);
  float diag = .22 * (exp(-(d.x * 32. + d.y * 8.5)) + exp(-(d.y * 32. + d.x * 8.5)));
  float rayEdge = 1. - smoothstep(.52, 1., r);
  float rays = (vRay * .68 + hRay * .58 + diag) * rayEdge;

  vec3 color = vec3(.42, .68, 1.) * (bloom + rays * .52)
    + vec3(.72, .88, 1.) * (inner + rays * .48)
    + vec3(.98, .99, 1.) * core;

  vec3 mapped = 1. - exp(-color * uAlpha * 1.35);
  float alpha = clamp((core + inner + bloom + rays * .75) * uAlpha, 0., 1.);
  finalColor = vec4(mapped, alpha);
}`;

export function guideStarLayout({ width, height, mobile }: Viewport) {
  return { x: width * (mobile ? .76 : .70), y: height * (mobile ? .33 : .25), scale: mobile ? .88 : 1.05 };
}

export function guideStarOpacity(look: number, time: number): number {
  return .72 + .22 * look + .06 * Math.sin(time * .90);
}

export function createGuideStar(context: SceneContext) {
  const geometry = new MeshGeometry({
    positions: new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });
  const uniforms = new UniformGroup({
    uAlpha: { type: 'f32', value: 0 },
  });
  const shader = Shader.from({ gl: { vertex: VERTEX, fragment: FRAGMENT }, resources: { uniforms } });
  context.own({ dispose() { geometry.destroy(true); shader.destroy(); } });
  const view = new Mesh({ geometry, shader, blendMode: 'add', eventMode: 'none', visible: false });
  return {
    view,
    update(x: number, y: number, scale: number, alpha: number) {
      view.visible = alpha > .004;
      if (!view.visible) return;
      view.position.set(x, y);
      view.scale.set(scale);
      uniforms.uniforms.uAlpha = alpha;
    },
    dispose() {},
  };
}
