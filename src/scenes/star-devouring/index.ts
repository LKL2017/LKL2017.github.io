import { Buffer, BufferUsage, Container, Geometry, Mesh, MeshGeometry, Rectangle, Shader, UniformGroup } from 'pixi.js';
import type { Scene, SceneFrame } from '../../engine/contracts.ts';
import { createGalaxyBackdrop } from '../../visuals/galaxy/backdrop.ts';
import { seededRandom } from '../../visuals/galaxy/galaxy.ts';
import { fract } from '../../visuals/galaxy/sampling.ts';
import { createSolarLight, easedRange, solarLayout, type EclipsePose } from '../../visuals/solar/eclipse.ts';

interface InfallStar {
  phase: number;
  scatter: number;
  brightness: number;
  width: number;
  lane: number;
  rate: number;
}

const HORIZON_VERTEX = `#version 300 es
precision highp float;
in vec2 aPosition;
out vec2 vPoint;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

void main() {
  vPoint = aPosition;
  vec3 screen = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.);
  gl_Position = vec4(screen.xy, 0., 1.);
}`;

const HORIZON_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vPoint;
out vec4 finalColor;
uniform float uShadow;
uniform float uArc;
uniform float uPhase;
uniform float uTime;

void main() {
  float r = length(vPoint);
  if (r > 3.2 || (uShadow < .002 && uArc < .002)) discard;
  float aa = max(fwidth(r) * .65, .008);

  // Pure black event-horizon void occluding the shrinking stellar nucleus behind it.
  float hole = (1. - smoothstep(1. - aa, 1. + aa, r)) * uShadow;

  // Continuous single-sided golden photon ring & soft gravitational accretion veil.
  float angle = atan(vPoint.y, vPoint.x);
  // Measure angular distance along the warm illuminated crescent (1.16..4.54 + uPhase).
  float rel = mod(angle - (1.16 + uPhase) + 6.283185, 6.283185);
  float arcNorm = clamp(rel / 3.38, 0., 1.);
  float inArc = step(rel, 3.38);
  float envelope = pow(sin(arcNorm * 3.1415926), 1.35) * inArc;

  // Flowing plasma ripple along the event horizon rim.
  float ripple = .74 + .26 * cos(arcNorm * 11. - uTime * 2.4 + .6 * sin(arcNorm * 5. + uTime * 1.1));
  float fineShear = .82 + .18 * sin(arcNorm * 27. - uTime * 4.2);

  float outside = max(r - 1., 0.);
  float dr = r - 1.015;
  float photonRing = exp(-abs(dr) * 42.) * (.55 + .45 * fineShear);
  float innerGlow = exp(-outside * 9.5) * smoothstep(-.03, .02, r - 1.) * .42;
  float outerVeil = exp(-outside * 3.2) * smoothstep(-.02, .05, r - 1.) * .16;
  float edgeTaper = 1. - smoothstep(2.1, 3.15, r);

  // Subtle full-circumference dark-amber rim whisper so the black void reads as a sphere in space.
  float darkRim = exp(-abs(r - 1.01) * 34.) * .12 * (1. - .5 * envelope);

  float crescent = envelope * ripple * uArc * edgeTaper;
  vec3 ringCol = vec3(1., .93, .78) * photonRing * crescent * 1.15
    + vec3(1., .64, .28) * (innerGlow * crescent + darkRim * uArc)
    + vec3(.58, .36, .76) * outerVeil * crescent * .65;

  // Smooth Filmic roll-off keeps highlights incandescent without flat clipping.
  vec3 mapped = 1. - exp(-ringCol * 1.35);
  float lightAlpha = max(mapped.r, max(mapped.g, mapped.b));
  float alpha = max(hole, clamp(lightAlpha, 0., 1.));
  finalColor = vec4(mapped, alpha);
}`;

const INFALL_VERTEX = `#version 300 es
precision highp float;
in vec2 aPosition;
in vec2 aUV;
in vec4 aColor;
in float aKind; // 0 = optical spark, 1 = elongated shear streak
out vec2 vUV;
out vec4 vColor;
flat out float vKind;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

void main() {
  vUV = aUV;
  vColor = aColor;
  vKind = aKind;
  vec3 screen = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.);
  gl_Position = vec4(screen.xy, 0., 1.);
}`;

const INFALL_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUV;
in vec4 vColor;
flat in float vKind;
out vec4 finalColor;

void main() {
  if (vColor.a < .003) discard;
  vec2 p = vUV * 2. - 1.;
  if (vKind > .5) {
    // Silky tidal-shear streak accelerating toward the event horizon (head at p.x = +1).
    float across = abs(p.y);
    float core = exp(-across * across * 24.);
    float halo = exp(-across * across * 4.5) * .32;
    float along = smoothstep(-1., .76, p.x);
    float tail = pow(along, 1.85) * (1. - smoothstep(.86, 1., p.x));
    float head = exp(-pow((p.x - .82) * 5.8, 2.) - across * across * 14.) * .82;
    float energy = ((core + halo) * tail + head) * vColor.a;
    vec3 col = mix(vColor.rgb, vec3(1., .96, .88), clamp(core * .36 + head * .65, 0., 1.));
    vec3 mapped = 1. - exp(-col * energy * 1.35);
    finalColor = vec4(mapped, clamp(energy, 0., 1.));
    return;
  }
  float r = length(p);
  if (r > 1.) discard;
  float edge = max(fwidth(r) * .55, .04);
  float core = 1. - smoothstep(.20 - edge, .20 + edge, r);
  float halo = exp(-r * r * 6.0) * .45 * (1. - smoothstep(.70, 1., r));
  float energy = (core * 1.05 + halo) * vColor.a;
  vec3 col = mix(vColor.rgb, vec3(1., .96, .90), core * .68);
  finalColor = vec4(col * energy, clamp(energy, 0., 1.));
}`;

function streamPoint(p: number, point: InfallStar, radius: number, span: number) {
  const distance = radius * 1.015 + span * (1 - p ** 1.65);
  const angle = -2.73 + point.lane * .33 + p ** 1.48 * (2.95 - point.lane * .28) + point.scatter;
  const axisRatio = .60 + .40 * easedRange(p, .40, .87);
  return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance * axisRatio };
}

const MAX_INFALL_QUADS = 540;

export function createScene(): Scene {
  const view = new Container({ eventMode: 'none' });
  const sky = createGalaxyBackdrop(false, 'center');
  view.addChild(sky.view);
  let frame: SceneFrame | undefined;
  let glow: ReturnType<typeof createSolarLight>;
  let horizonMesh: Mesh<MeshGeometry, Shader>;
  let horizonUniforms: UniformGroup;
  let infallMesh: Mesh<Geometry, Shader>;
  let infallPos: Float32Array;
  let infallCol: Float32Array;
  let infallKind: Float32Array;
  let infallPosBuf: Buffer;
  let infallColBuf: Buffer;
  let infallKindBuf: Buffer;
  let infallGeom: Geometry;
  let particles: InfallStar[] = [];
  let diagnostics: Record<string, unknown> = {};

  return {
    view,
    async prepare(context, signal) {
      await sky.prepare(context, signal);
      signal.throwIfAborted();
      const random = seededRandom(context.seed);
      particles = Array.from({ length: 290 }, (_, i) => ({
        phase: random(), scatter: (random() - .5) * .060,
        brightness: .30 + random() * .68, width: .58 + random() * 1.05,
        lane: i % 3, rate: .38 + random() * .14,
      }));

      // 1. Continuous event-horizon void + golden photon-ring shader mesh.
      const extent = 3.2;
      const horizonGeom = new MeshGeometry({
        positions: new Float32Array([-extent, -extent, extent, -extent, extent, extent, -extent, extent]),
        indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
      });
      horizonUniforms = new UniformGroup({
        uShadow: { type: 'f32', value: 0 },
        uArc: { type: 'f32', value: 0 },
        uPhase: { type: 'f32', value: 0 },
        uTime: { type: 'f32', value: 0 },
      });
      const horizonShader = Shader.from({ gl: { vertex: HORIZON_VERTEX, fragment: HORIZON_FRAGMENT }, resources: { uniforms: horizonUniforms } });
      horizonMesh = new Mesh({ geometry: horizonGeom, shader: horizonShader, eventMode: 'none', visible: false });

      // 2. Optical infall stardust streaks & rim sparks batch.
      infallPos = new Float32Array(MAX_INFALL_QUADS * 8);
      const uvs = new Float32Array(MAX_INFALL_QUADS * 8);
      infallCol = new Float32Array(MAX_INFALL_QUADS * 16);
      infallKind = new Float32Array(MAX_INFALL_QUADS * 4);
      const indices = new Uint16Array(MAX_INFALL_QUADS * 6);
      for (let i = 0; i < MAX_INFALL_QUADS; i++) {
        uvs.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8);
        const v = i * 4;
        indices.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
      }
      infallPosBuf = new Buffer({ data: infallPos, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
      infallColBuf = new Buffer({ data: infallCol, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
      infallKindBuf = new Buffer({ data: infallKind, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
      infallGeom = new Geometry({
        attributes: {
          aPosition: { buffer: infallPosBuf, format: 'float32x2' },
          aUV: { buffer: uvs, format: 'float32x2' },
          aColor: { buffer: infallColBuf, format: 'float32x4' },
          aKind: { buffer: infallKindBuf, format: 'float32' },
        },
        indexBuffer: indices,
      });
      const infallShader = Shader.from({ gl: { vertex: INFALL_VERTEX, fragment: INFALL_FRAGMENT } });
      infallMesh = new Mesh({ geometry: infallGeom, shader: infallShader, blendMode: 'add', eventMode: 'none', visible: false });

      context.own({
        dispose() {
          horizonGeom.destroy(true);
          horizonShader.destroy();
          infallGeom.destroy(true);
          infallShader.destroy();
        },
      });

      glow = createSolarLight(context);
      view.addChild(horizonMesh, infallMesh, glow.view);
    },
    resize(viewport) { sky.resize(viewport); },
    sample(next) { frame = next; },
    render() {
      if (!frame) return;
      const { viewport, reducedMotion, ambientTime } = frame;
      const q = reducedMotion ? (frame.q < .16 ? 0 : frame.q < .68 ? .47 : frame.q < .87 ? .78 : 1) : frame.q;
      const contraction = easedRange(q, .01, .23);
      const dimming = easedRange(q, .09, .48);
      const vanish = easedRange(q, .57, .74);
      const ember = easedRange(q, .85, 1);
      const time = reducedMotion ? 0 : ambientTime;
      sky.setCore(1 - dimming, 1 - .66 * contraction, 1 - easedRange(q, .01, .58));
      sky.sample({ ...frame, scrollDriven: true, q: 1 });
      sky.render();
      const { centerX: x, centerY: y } = sky.state().projection;
      const short = Math.min(viewport.width, viewport.height);
      const r = short * (.013 + .045 * contraction);

      const active = contraction > .0001 && vanish < 1;
      horizonMesh.visible = active;
      let quadCount = 0;

      function pushQuad(
        x0: number, y0: number, x1: number, y1: number,
        x2: number, y2: number, x3: number, y3: number,
        cr: number, cg: number, cb: number, alpha: number, kind: number,
      ) {
        if (alpha <= .005 || quadCount >= MAX_INFALL_QUADS) return;
        const i = quadCount++;
        infallPos.set([x0, y0, x1, y1, x2, y2, x3, y3], i * 8);
        const a = Math.min(1, alpha);
        for (let j = 0; j < 4; j++) {
          infallCol.set([cr, cg, cb, a], i * 16 + j * 4);
          infallKind[i * 4 + j] = kind;
        }
      }

      function pushSpark(px: number, py: number, radius: number, cr: number, cg: number, cb: number, alpha: number) {
        const s = radius * 3.4;
        pushQuad(px - s, py - s, px + s, py - s, px + s, py + s, px - s, py + s, cr, cg, cb, alpha, 0);
      }

      function pushStreak(x0: number, y0: number, x1: number, y1: number, halfW: number, cr: number, cg: number, cb: number, alpha: number) {
        const dx = x1 - x0;
        const dy = y1 - y0;
        const len = Math.hypot(dx, dy);
        if (len < .5) return;
        const nx = -dy / len * halfW;
        const ny = dx / len * halfW;
        pushQuad(x0 - nx, y0 - ny, x1 - nx, y1 - ny, x1 + nx, y1 + ny, x0 + nx, y0 + ny, cr, cg, cb, alpha, 1);
      }

      if (active) {
        const arc = easedRange(q, .025, .23) * (1 - vanish);
        horizonMesh.position.set(x, y);
        horizonMesh.scale.set(r);
        Object.assign(horizonUniforms.uniforms, {
          uShadow: contraction * (1 - vanish),
          uArc: arc,
          uPhase: q * .42,
          uTime: time,
        });

        // Luminous stardust sparks shimmering right along the bright side of the photon ring.
        const rimSparks = viewport.mobile ? 34 : 48;
        for (let i = 0; i < rimSparks && arc > .005; i++) {
          const f = i / (rimSparks - 1);
          const a = 1.16 + f * 3.38 + q * .42;
          const pulse = .68 + .32 * Math.cos(f * 13 - time * 2.7);
          const strength = Math.sin(f * Math.PI) ** 1.35 * arc * pulse;
          const edge = r * (1.015 + .028 * Math.sin(i * 2.9 + time * .8));
          pushSpark(
            x + edge * Math.cos(a),
            y + edge * Math.sin(a),
            .55 + .55 * strength,
            1., .80, .52,
            strength * (.58 + .25 * Math.sin(i * 14.7)),
          );
        }

        // Spiraling optical infall stardust streams heating from cool sapphire-violet to incandescent gold.
        const intake = easedRange(q, .11, .29) * (1 - easedRange(q, .49, .68));
        const travel = easedRange(q, .18, .69);
        const remaining = 1 - .59 * easedRange(q, .42, .69);
        const count = viewport.mobile ? 216 : particles.length;
        for (let i = 0; i < count && intake > .001; i++) {
          const point = particles[i]!;
          const p = fract(point.phase + travel * (.64 + point.lane * .10) + time * point.rate);
          const packet = .38 + .62 * (.5 + .5 * Math.cos(p * 13 - time * 2.2 + point.lane * 2.1)) ** 2;
          const alpha = point.brightness * intake * packet * easedRange(p, 0, .11)
            * (1 - easedRange(p, .89, .995)) * (1 + .65 * easedRange(p, .56, .92));
          if (alpha < .02) continue;

          const span = short * (.182 - point.lane * .024) * remaining;
          const head = streamPoint(p, point, r, span);
          // Gravitational heating: cool periwinkle/ice-blue outer dust heats into glowing amber-white near the rim.
          const heat = easedRange(p, .38, .90);
          const baseR = point.lane === 2 ? .68 : 1.;
          const baseG = point.lane === 2 ? .74 : .74;
          const baseB = point.lane === 2 ? 1. : .54;
          const cr = baseR + (1. - baseR) * heat;
          const cg = baseG + (.88 - baseG) * heat;
          const cb = baseB + (.64 - baseB) * heat;

          if (p > .22 && i % 2 === 0) {
            const trailStep = .018 + .034 * p;
            const tail = streamPoint(Math.max(0, p - trailStep), point, r, span);
            pushStreak(x + tail.x, y + tail.y, x + head.x, y + head.y,
              (1.1 + point.width * .95) * (1 - .18 * p), cr, cg, cb, alpha * .92);
          } else {
            pushSpark(x + head.x, y + head.y, point.width * (1.05 - .22 * p), cr, cg, cb, alpha * .95);
          }
        }
      }

      infallMesh.visible = quadCount > 0;
      if (infallMesh.visible) {
        infallMesh.boundsArea = new Rectangle(0, 0, viewport.width, viewport.height);
        infallGeom.indexCount = quadCount * 6;
        infallPosBuf.update(quadCount * 8 * Float32Array.BYTES_PER_ELEMENT);
        infallColBuf.update(quadCount * 16 * Float32Array.BYTES_PER_ELEMENT);
        infallKindBuf.update(quadCount * 4 * Float32Array.BYTES_PER_ELEMENT);
      }

      const afterglow: EclipsePose = { ember, diamond: 0, corona: 0, uncover: 0 };
      glow.update(solarLayout(viewport), afterglow, time);
      diagnostics = { contraction, dimming, vanish, ember };
    },
    reset(reason) { sky.reset(reason); },
    dispose() { sky.dispose(); view.destroy({ children: true }); frame = undefined; },
    diagnostics() { return diagnostics; },
  };
}
