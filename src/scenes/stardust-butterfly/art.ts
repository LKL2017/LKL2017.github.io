import { Container, Geometry, Mesh, MeshGeometry, Rectangle, Shader, UniformGroup } from 'pixi.js';
import type { SceneContext } from '../../engine/contracts.ts';
import type { GalaxyFrame } from '../../visuals/galaxy/backdrop.ts';
import { starAppearance } from '../../visuals/galaxy/appearance.ts';
import { flightPose, projectWing, wingBoundary, wingDust, type FlightPose } from './pose.ts';
import { smooth, type ButterflyActor } from './stream.ts';

const WING_VERTEX = `#version 300 es
precision highp float;
in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

void main() {
  vUV = aUV;
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0)).xy, 0., 1.);
}`;

const WING_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 finalColor;
uniform vec4 uTint;
uniform vec2 uMeta; // x = hindFlag (0 or 1), y = shimmer phase

void main() {
  if (uTint.a < .003) discard;
  float r = vUV.x;     // 0 at wing root -> 1 at outer wing margin
  float theta = vUV.y; // 0..1 along wing boundary

  // Translucent stained-glass silk base, brightening softly near the root and outer rim.
  float baseVeil = .14 + .16 * pow(r, 1.4) + .18 * exp(-r * 3.8);

  // Delicate radial luminous veins curving gently from wing root to margin.
  float veinCount = mix(6.5, 5.0, uMeta.x);
  float veinWave = abs(sin((theta * veinCount + r * .28) * 3.14159));
  float veins = pow(1. - veinWave, 7.5) * smoothstep(.08, .35, r) * (1. - .22 * r);

  // Sub-marginal gossamer lace ring and crisp iridescent outer wing margin.
  float lace = exp(-pow((r - .82) / .065, 2.)) * (.55 + .45 * cos(theta * 38.));
  float rim = smoothstep(.85, 1., r);

  // Subtle pearlescent iridescence shifting from ice-cyan core to orchid-violet outer edge.
  float shimmer = .84 + .16 * sin(uMeta.y + r * 4.5 + theta * 6.283);
  vec3 rootCol = mix(uTint.rgb, vec3(.86, .95, 1.), .48);
  vec3 outerCol = mix(uTint.rgb, vec3(.72, .62, 1.), .36);
  vec3 wingCol = mix(rootCol, outerCol, smoothstep(.22, .92, r));
  vec3 accent = mix(wingCol, vec3(.94, .97, 1.), .62);

  vec3 light = wingCol * (baseVeil + lace * .26) + accent * (veins * .42 + rim * .68);
  light *= shimmer;
  float alpha = clamp((baseVeil + veins * .36 + lace * .22 + rim * .62) * uTint.a, 0., 1.);
  finalColor = vec4(light * uTint.a, alpha);
}`;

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
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0)).xy, 0., 1.);
  vUV = aUV; vColor = aColor; vHalo = aHalo;
}`;

const POINT_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUV;
in vec4 vColor;
flat in float vHalo;
out vec4 finalColor;
void main() {
  vec2 p = vUV * 2. - 1.;
  float r = length(p);
  if (r > 1. || vColor.a < .001) discard;
  if (vHalo > .5) {
    float falloff = 1. - smoothstep(0., 1., r);
    float alpha = falloff * falloff * vColor.a;
    finalColor = vec4(vColor.rgb * alpha, alpha);
    return;
  }
  float edge = max(fwidth(r) * .5, .025);
  float core = 1. - smoothstep(.22 - edge, .22 + edge, r);
  float halo = exp(-r * r * 11.5) * .24 * (1. - smoothstep(.72, 1., r));
  float alpha = (core * 1.05 + halo) * vColor.a;
  vec3 col = mix(vColor.rgb, vec3(.96, .99, 1.), core * .55);
  finalColor = vec4(col * alpha, clamp(alpha, 0., 1.));
}`;

interface Wing {
  side: number;
  hind: boolean;
  geometry: MeshGeometry;
  mesh: Mesh<MeshGeometry, Shader>;
  tint: Float32Array;
  meta: Float32Array;
}

const WING_DUST_COUNT = 136;
const BODY_AND_ANTENNAE = 21;
const WAKE_POINTS_PER_ACTOR = 9;
const GLOW_POINTS_PER_ACTOR = 3;
const CORE_POINTS_PER_ACTOR = WING_DUST_COUNT + BODY_AND_ANTENNAE + WAKE_POINTS_PER_ACTOR;
const POINTS_PER_ACTOR = CORE_POINTS_PER_ACTOR + GLOW_POINTS_PER_ACTOR;

/** A bounded optical star-point mesh and forty luminous stained-glass Pixi wing meshes.
 * No image assets, feedback buffers, independent clock, or runtime path tessellation. */
export function createButterflyArt(context: SceneContext) {
  const totalPoints = POINTS_PER_ACTOR * 10;
  const view = new Container({ eventMode: 'none' });
  const groups: Container[] = [];
  const wings: Wing[][] = [];
  const patterns = Array.from({ length: 10 }, (_, i) => wingDust(context.seed + i * 79));

  for (let i = 0; i < 10; i++) {
    const group = new Container({ eventMode: 'none', sortableChildren: true });
    groups.push(group);
    view.addChild(group);
    const list: Wing[] = [];
    for (const side of [-1, 1]) {
      for (const hind of [true, false]) {
        const positions = new Float32Array(34 * 2);
        const uvs = new Float32Array(34 * 2);
        const indices = new Uint32Array(32 * 3);
        // Root at u = 0, outer wing margin vertices at u = 1 with perimeter coordinate v = j / 32.
        uvs.set([0, .5], 0);
        for (let j = 0; j <= 32; j++) uvs.set([1, j / 32], (j + 1) * 2);
        for (let j = 0; j < 32; j++) indices.set([0, j + 1, j + 2], j * 3);
        const geometry = new MeshGeometry({ positions, uvs, indices });
        const tint = new Float32Array([1, 1, 1, 0]);
        const meta = new Float32Array([hind ? 1 : 0, 0]);
        const uniforms = new UniformGroup({
          uTint: { type: 'vec4<f32>', value: tint },
          uMeta: { type: 'vec2<f32>', value: meta },
        });
        const shader = Shader.from({ gl: { vertex: WING_VERTEX, fragment: WING_FRAGMENT }, resources: { uniforms } });
        context.own({ dispose() { geometry.destroy(true); shader.destroy(); } });
        const mesh = new Mesh({ geometry, shader, blendMode: 'add', eventMode: 'none' });
        group.addChild(mesh);
        list.push({ side, hind, geometry, mesh, tint, meta });
      }
    }
    wings.push(list);
  }

  const positions = new Float32Array(totalPoints * 8);
  const colors = new Float32Array(totalPoints * 16);
  const uv = new Float32Array(totalPoints * 8);
  const indices = new Uint32Array(totalPoints * 6);
  const halos = new Float32Array(totalPoints * 4);
  for (let i = 0; i < totalPoints; i++) {
    uv.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8);
    const v = i * 4;
    indices.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
    if (i % POINTS_PER_ACTOR >= CORE_POINTS_PER_ACTOR) halos.fill(1, v, v + 4);
  }
  const geometry = new Geometry({
    attributes: {
      aPosition: { buffer: positions, format: 'float32x2' },
      aUV: { buffer: uv, format: 'float32x2' },
      aColor: { buffer: colors, format: 'float32x4' },
      aHalo: { buffer: halos, format: 'float32' },
    },
    indexBuffer: indices,
  });
  const shader = Shader.from({ gl: { vertex: POINT_VERTEX, fragment: POINT_FRAGMENT } });
  context.own({ dispose() { geometry.destroy(true); shader.destroy(); } });
  const points = new Mesh({ geometry, shader, blendMode: 'add', eventMode: 'none' });
  view.addChild(points);
  const forewingTip = wingBoundary(false, .48);
  let cursor = 0;

  function dot(x: number, y: number, size: number, color: readonly number[], alpha: number) {
    const r = Math.max(.80, size * 3.8);
    const i = cursor++;
    positions.set([x - r, y - r, x + r, y - r, x + r, y + r, x - r, y + r], i * 8);
    const a = Math.max(0, Math.min(1, alpha));
    for (let j = 0; j < 4; j++) colors.set([color[0]!, color[1]!, color[2]!, a], i * 16 + j * 4);
  }

  let poses: FlightPose[] = [];
  return {
    view,
    update(actors: readonly ButterflyActor[], sky: GalaxyFrame, time: number, mobile: boolean, reduced: boolean, scrollDriven = false) {
      poses = [];
      colors.fill(0);
      groups.forEach(group => { group.visible = false; });
      const projection = sky.projection;
      points.boundsArea = new Rectangle(0, 0, projection.width, projection.height);
      const hidden: { id: number; amount: number }[] = [];

      actors.forEach((actor, i) => {
        cursor = i * POINTS_PER_ACTOR;
        const morph = actor.morph;
        const wingAlpha = smooth((morph - .28) / .60);
        const bodyAlpha = smooth((morph - .10) / .42);
        const pose = flightPose(actor, time, morph, projection, mobile, reduced, scrollDriven);
        poses.push(pose);
        const appearance = starAppearance(actor.star, actor.phase, actor.radius, sky);
        const color = appearance.color.map(v => .44 + v * .56);
        const sourceAlpha = appearance.alpha;
        const visibility = smooth((sky.revealRadius - actor.radius + .035) / .07);
        const wingLight = wingAlpha * visibility * sky.settings.starBrightness;
        hidden.push({ id: actor.id, amount: bodyAlpha * visibility });

        const body = projectWing(0, 0, 0, false, pose, projection);
        const idle = scrollDriven ? smooth((morph - .98) / .02) : wingAlpha;
        const bx = actor.x;
        const by = actor.y + (reduced ? 0 : Math.sin(pose.phase - .8) * .45 * idle);
        const group = groups[i]!;
        group.position.set(bx, by);
        group.visible = wingLight > .001;

        // Luminous stained-glass wings with subtle wingbeat spread brightening.
        const spreadBoost = .78 + .32 * Math.max(0, Math.cos(pose.flap));
        wings[i]!.forEach(wing => {
          const root = projectWing(wing.side * .035, .04, wing.side, wing.hind, pose, projection);
          wing.geometry.positions.set([root.x, root.y], 0);
          let depth = 0;
          for (let j = 0; j <= 32; j++) {
            const edge = wingBoundary(wing.hind, j / 32);
            const p = projectWing(edge[0] * wing.side, edge[1], wing.side, wing.hind, pose, projection);
            wing.geometry.positions.set([p.x, p.y], (j + 1) * 2);
            depth += p.z;
          }
          wing.geometry.getBuffer('aPosition').update();
          wing.mesh.zIndex = depth;
          wing.mesh.boundsArea = new Rectangle(-pose.size * 2, -pose.size * 2, pose.size * 4, pose.size * 4);
          wing.tint[0] = color[0]!;
          wing.tint[1] = color[1]!;
          wing.tint[2] = color[2]!;
          wing.tint[3] = .58 * wingLight * spreadBoost * (wing.hind ? .84 : 1);
          wing.meta[1] = time * 1.9 + actor.star.phase * 5. + wing.side * .9;
        });

        patterns[i]!.forEach(p => {
          const at = projectWing(p.x, p.y, p.side, p.hind, pose, projection);
          dot(bx + at.x, by + at.y, p.size * (p.rim ? 1.15 : 1), color, p.alpha * wingLight * (p.rim ? 1.62 : 1.18));
        });

        // Head, thorax and tapered abdomen remain visible through edge-on wing poses.
        const bodyPose = { ...pose, morph: Math.max(.35, morph) };
        const bodyLight = sourceAlpha * bodyAlpha * visibility * (1 + .62 * wingAlpha);
        for (let j = 0; j < 10; j++) {
          const y = -.18 + j * .052;
          const at = projectWing(0, y, 0, false, bodyPose, projection);
          dot(bx + at.x, by + at.y, j === 2 ? .86 : .49 - j * .012, color,
            bodyLight * (j === 2 ? 1.42 : .80));
        }

        // Fine paired antennae remain delicate points.
        for (const side of [-1, 1]) {
          for (let j = 0; j < 5; j++) {
            const at = projectWing(side * (.018 + j * .018), -.20 - j * .027, 0, false, pose, projection);
            dot(bx + at.x, by + at.y, .29, color, .52 * wingLight);
          }
        }

        // Original stellar core carries the first part of the identity handoff.
        dot(bx + body.x, by + body.y, .68 + Math.sin(morph * Math.PI) * .22, appearance.color,
          sourceAlpha * bodyAlpha * visibility * (1 - smooth((morph - .45) / .55)));

        // Deterministic trailing stardust wake shed gently behind flying butterflies (zero feedback buffer).
        const wakeReveal = wingLight * smooth((morph - .62) / .38);
        const dirX = Math.sin(pose.heading);
        const dirY = -Math.cos(pose.heading) * projection.axisRatio;
        const dirLen = Math.hypot(dirX, dirY) || 1;
        const backX = -dirX / dirLen;
        const backY = -dirY / dirLen;
        const perpX = -backY;
        const perpY = backX;
        for (let w = 0; w < WAKE_POINTS_PER_ACTOR; w++) {
          const phase = (time * .58 + actor.star.phase * 3.1 + w / WAKE_POINTS_PER_ACTOR) % 1;
          const dist = pose.size * (.38 + phase * 1.95);
          const flutter = Math.sin(phase * 8.5 + w * 2.1 + actor.star.phase * 7.) * pose.size * (.14 + .22 * phase);
          const fade = smooth(phase / .16) * (1 - smooth((phase - .20) / .80));
          const wx = bx + backX * dist + perpX * flutter;
          const wy = by + backY * dist + perpY * flutter;
          dot(wx, wy, (.42 + (1 - phase) * .36) * (mobile ? .92 : 1.05), color,
            wakeReveal * fade * (.52 + .24 * Math.sin(pose.phase + w)));
        }

        // Subtle luminous thorax & forewing-tip breath glow (strictly scaled by wingLight / starBrightness).
        const glowBreath = .74 + .26 * Math.max(0, Math.cos(pose.flap));
        const thorax = projectWing(0, -.076, 0, false, bodyPose, projection);
        dot(bx + thorax.x, by + thorax.y, mobile ? 2.15 : 2.75, color, .36 * bodyLight * wingAlpha * glowBreath);
        for (const side of [-1, 1]) {
          const tip = projectWing(forewingTip[0] * side, forewingTip[1], side, false, pose, projection);
          dot(bx + tip.x, by + tip.y, mobile ? 1.55 : 2.0, color, .28 * wingLight * glowBreath);
        }
      });

      geometry.getBuffer('aPosition').update();
      geometry.getBuffer('aColor').update();
      return hidden;
    },
    poses: () => poses.map(p => ({ flap: p.flap, pitch: p.pitch, bank: p.bank, heading: p.heading, morph: p.morph, size: p.size })),
  };
}
