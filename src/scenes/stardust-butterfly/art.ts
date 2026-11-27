import { Container, Geometry, Mesh, MeshGeometry, Rectangle, Shader } from 'pixi.js';
import type { SceneContext } from '../../engine/contracts.ts';
import type { GalaxyFrame } from '../../visuals/galaxy/backdrop.ts';
import { starAppearance } from '../../visuals/galaxy/appearance.ts';
import { flightPose, projectWing, wingBoundary, wingDust, type FlightPose } from './pose.ts';
import { smooth, type ButterflyActor } from './stream.ts';

const POINT_VERTEX = `#version 300 es
precision highp float;
in vec2 aPosition;
in vec2 aUV;
in vec4 aColor;
in float aHalo;
out vec2 vUV;
out vec4 vColor;
flat out float vHalo;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  gl_Position = vec4((uProjectionMatrix*uWorldTransformMatrix*uTransformMatrix*vec3(aPosition,1.0)).xy,0.,1.);
  vUV=aUV;vColor=aColor;vHalo=aHalo;
}`;
const POINT_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUV;
in vec4 vColor;
flat in float vHalo;
out vec4 finalColor;
void main() {
  vec2 p=vUV*2.-1.;float r=length(p);
  if(r>1.||vColor.a<.001)discard;
  if (vHalo > .5) {
    float falloff = 1. - smoothstep(0., 1., r);
    float alpha = falloff * falloff * vColor.a;
    finalColor = vec4(vColor.rgb * alpha, alpha);
    return;
  }
  float edge=max(fwidth(r)*.5,.025);
  float core=1.-smoothstep(.21-edge,.21+edge,r);
  float alpha=(core+exp(-r*r*17.)*.085*(1.-core))*vColor.a;
  finalColor=vec4(vColor.rgb*alpha,alpha);
}`;

interface Wing { side: number; hind: boolean; geometry: MeshGeometry; mesh: Mesh<MeshGeometry> }
const CORE_POINTS_PER_ACTOR = 136 + 21;

/** A bounded star-point mesh and forty tiny standard Pixi wing meshes.
 * No image assets, feedback, independent clock, or runtime path tessellation. */
export function createButterflyArt(context: SceneContext) {
  const previewGlow = import.meta.env.DEV && import.meta.env.VITE_STUDY_TOOLS === '1'
    && new URLSearchParams(location.search).get('butterfly') === 'glow';
  const pointsPerActor = CORE_POINTS_PER_ACTOR + (previewGlow ? 3 : 0);
  const totalPoints = pointsPerActor * 10;
  const view = new Container({ eventMode: 'none' });
  const groups: Container[] = [], wings: Wing[][] = [];
  const patterns = Array.from({ length: 10 }, (_, i) => wingDust(context.seed + i * 79));
  for (let i = 0; i < 10; i++) {
    const group = new Container({ eventMode: 'none', sortableChildren: true });
    groups.push(group); view.addChild(group);
    const list: Wing[] = [];
    for (const side of [-1, 1]) for (const hind of [true, false]) {
      const positions = new Float32Array(34 * 2), indices = new Uint32Array(32 * 3);
      for (let j = 0; j < 32; j++) indices.set([0, j + 1, j + 2], j * 3);
      const geometry = new MeshGeometry({ positions, uvs: new Float32Array(positions.length), indices });
      context.own({ dispose: () => geometry.destroy(true) });
      const mesh = new Mesh({ geometry, blendMode: 'add', eventMode: 'none' });
      group.addChild(mesh); list.push({ side, hind, geometry, mesh });
    }
    wings.push(list);
  }
  const positions = new Float32Array(totalPoints * 8), colors = new Float32Array(totalPoints * 16);
  const uv = new Float32Array(totalPoints * 8), indices = new Uint32Array(totalPoints * 6);
  const halos = new Float32Array(totalPoints * 4);
  for (let i = 0; i < totalPoints; i++) {
    uv.set([0,0,1,0,1,1,0,1], i * 8);
    const v = i * 4; indices.set([v,v+1,v+2,v,v+2,v+3], i * 6);
    if (i % pointsPerActor >= CORE_POINTS_PER_ACTOR) halos.fill(1, v, v + 4);
  }
  const geometry = new Geometry({ attributes: { aPosition: { buffer: positions, format: 'float32x2' },
    aUV: { buffer: uv, format: 'float32x2' }, aColor: { buffer: colors, format: 'float32x4' },
    aHalo: { buffer: halos, format: 'float32' } }, indexBuffer: indices });
  const shader = Shader.from({ gl: { vertex: POINT_VERTEX, fragment: POINT_FRAGMENT } });
  context.own({ dispose() { geometry.destroy(true); shader.destroy(); } });
  const points = new Mesh({ geometry, shader, blendMode: 'add', eventMode: 'none' }); view.addChild(points);
  const forewingTip = wingBoundary(false, .48);
  let cursor = 0;
  function dot(x: number, y: number, size: number, color: readonly number[], alpha: number) {
    const r = Math.max(.75, size * 3.6), i = cursor++;
    positions.set([x-r,y-r,x+r,y-r,x+r,y+r,x-r,y+r], i * 8);
    for (let j = 0; j < 4; j++) colors.set([color[0]!, color[1]!, color[2]!, Math.max(0, Math.min(1, alpha))], i * 16 + j * 4);
  }
  let poses: FlightPose[] = [];
  return {
    view,
    update(actors: readonly ButterflyActor[], sky: GalaxyFrame, time: number, mobile: boolean, reduced: boolean, scrollDriven = false) {
      poses = [];
      colors.fill(0); groups.forEach(group => { group.visible = false; });
      const projection = sky.projection;
      points.boundsArea = new Rectangle(0, 0, projection.width, projection.height);
      const hidden: { id: number; amount: number }[] = [];
      actors.forEach((actor, i) => {
        cursor = i * pointsPerActor;
        const morph = actor.morph;
        const wingAlpha = smooth((morph - .28) / .60);
        const bodyAlpha = smooth((morph - .10) / .42);
        const pose = flightPose(actor, time, morph, projection, mobile, reduced, scrollDriven); poses.push(pose);
        const appearance = starAppearance(actor.star, actor.phase, actor.radius, sky);
        const color = appearance.color.map(v => .38 + v * .62);
        const sourceAlpha = appearance.alpha;
        const visibility = smooth((sky.revealRadius - actor.radius + .035) / .07);
        const wingLight = wingAlpha * visibility * sky.settings.starBrightness;
        hidden.push({ id: actor.id, amount: bodyAlpha * visibility });
        const body = projectWing(0, 0, 0, false, pose, projection);
        const idle = scrollDriven ? smooth((morph - .98) / .02) : wingAlpha;
        const bx = actor.x, by = actor.y + (reduced ? 0 : Math.sin(pose.phase - .8) * .45 * idle);
        const group = groups[i]!; group.position.set(bx, by); group.visible = wingAlpha > .001 && visibility > .001;
        const packed = color.reduce((n, v, c) => n + (Math.round(v * 255) << (16 - c * 8)), 0);
        wings[i]!.forEach(wing => {
          const root = projectWing(wing.side * .035, .04, wing.side, wing.hind, pose, projection);
          wing.geometry.positions.set([root.x, root.y], 0);
          let depth = 0;
          for (let j = 0; j <= 32; j++) {
            const edge = wingBoundary(wing.hind, j / 32);
            const p = projectWing(edge[0] * wing.side, edge[1], wing.side, wing.hind, pose, projection);
            wing.geometry.positions.set([p.x, p.y], (j + 1) * 2); depth += p.z;
          }
          wing.geometry.getBuffer('aPosition').update();
          wing.mesh.zIndex = depth; wing.mesh.tint = packed;
          wing.mesh.alpha = .11 * wingLight * (wing.hind ? .82 : 1);
        });
        patterns[i]!.forEach(p => {
          const at = projectWing(p.x, p.y, p.side, p.hind, pose, projection);
          dot(bx + at.x, by + at.y, p.size * (p.rim ? 1.10 : 1), color, p.alpha * wingLight * (p.rim ? 1.45 : 1.12));
        });
        // Head, thorax and tapered abdomen remain visible through edge-on wing poses.
        const bodyPose = { ...pose, morph: Math.max(.35, morph) };
        const bodyLight = sourceAlpha * bodyAlpha * visibility * (1 + .55 * wingAlpha);
        for (let j = 0; j < 10; j++) {
          const y = -.18 + j * .052;
          const at = projectWing(0, y, 0, false, bodyPose, projection);
          dot(bx + at.x, by + at.y, j === 2 ? .80 : .47 - j * .012, color,
            bodyLight * (j === 2 ? 1.35 : .75));
        }
        // Fine paired antennae are points as well, not a neon outline.
        for (const side of [-1, 1]) for (let j = 0; j < 5; j++) {
          const at = projectWing(side * (.018 + j * .018), -.20 - j * .027, 0, false, pose, projection);
          dot(bx + at.x, by + at.y, .27, color, .45 * wingLight);
        }
        // The original stellar core carries the first part of the identity handoff.
        dot(bx + body.x, by + body.y, .64 + Math.sin(morph * Math.PI) * .20, appearance.color,
          sourceAlpha * bodyAlpha * visibility * (1 - smooth((morph - .45) / .55)));
        if (previewGlow) {
          const thorax = projectWing(0, -.076, 0, false, bodyPose, projection);
          dot(bx + thorax.x, by + thorax.y, mobile ? 2.05 : 2.65, color, .35 * bodyLight * wingAlpha);
          for (const side of [-1, 1]) {
            const tip = projectWing(forewingTip[0] * side, forewingTip[1], side, false, pose, projection);
            dot(bx + tip.x, by + tip.y, mobile ? 1.5 : 1.9, color, .31 * wingLight);
          }
        }
      });
      geometry.getBuffer('aPosition').update(); geometry.getBuffer('aColor').update();
      return hidden;
    },
    poses: () => poses.map(p => ({ flap: p.flap, pitch: p.pitch, bank: p.bank, heading: p.heading, morph: p.morph, size: p.size })),
  };
}
