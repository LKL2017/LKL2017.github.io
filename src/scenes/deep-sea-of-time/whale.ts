import { Buffer, BufferUsage, Container, Geometry, Mesh, Rectangle, Shader, UniformGroup } from 'pixi.js';
import type { Quality, SceneContext, Viewport } from '../../engine/contracts.ts';
import { seededRandom } from '../../visuals/galaxy/galaxy.ts';
import { easedRange } from '../../visuals/solar/eclipse.ts';
import { createAnimalStars } from './animal-stars.ts';

type Curve = readonly [number, number, number, number, number, number, number, number];
type Part = 'body' | 'nearFin' | 'farFin' | 'fluke';
interface WhaleStar { x: number; y: number; part: Part; radius: number; light: number; phase: number }
interface BodyVertex { x: number; y: number; u: number; v: number; part: Part; layer: number }

const BODY_VERTEX = `#version 300 es
precision highp float;
in vec2 aPosition;
in vec2 aUV;
in float aLayer;
out vec2 vUV;
out vec2 vScreen;
out float vLayer;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform vec2 uViewport;

void main() {
  vUV = aUV;
  vScreen = aPosition / uViewport;
  vLayer = aLayer;
  vec3 screen = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.);
  gl_Position = vec4(screen.xy, 0., 1.);
}`;

const BODY_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUV;
in vec2 vScreen;
in float vLayer;
out vec4 finalColor;
uniform float uAlpha;
uniform float uTime;

float softBeam(float x, float center, float spread) {
  float d = (x - center) / spread;
  return exp(-d * d);
}

void main() {
  if (uAlpha < .004) discard;
  float u = vUV.x;
  float v = vUV.y;
  // Softly feathered silhouette edges so the translucent whale blends seamlessly into deep water.
  float edgeV = smoothstep(0., .16, v) * (1. - smoothstep(.84, 1., v));
  float edgeU = smoothstep(0., .06, u) * (1. - smoothstep(.94, 1., u));
  float mask = edgeV * edgeU;
  if (mask < .004) discard;

  // Compute overhead sunlight beam strength right on the whale's skin.
  float sourceX = .53 + .034 * sin(.26 * uTime);
  float spread = 1. + 1.65 * vScreen.y;
  float fanX = (vScreen.x - sourceX + .08 * vScreen.y) / spread;
  float rays = softBeam(fanX, -.147 + .008 * sin(.44 * uTime), .040) * .55
    + softBeam(fanX, -.052 + .006 * sin(.52 * uTime + 1.8), .032) * .85
    + softBeam(fanX, .020 + .008 * sin(.38 * uTime + .6), .038) * .65
    + softBeam(fanX, .137 + .005 * sin(.43 * uTime + 3.1), .032) * .40;
  float causticWave = .65 + .35 * sin(vScreen.x * 36. + vScreen.y * 22. - uTime * 1.45 + sin(vScreen.y * 19. + uTime * .7));
  float sunlit = rays * exp(-1.9 * vScreen.y) * causticWave;

  // Dorsal spine catches cool aquamarine surface light; belly recedes into deep abyssal sapphire.
  float dorsalRim = exp(-v * 6.8) * (1. - .35 * u) * (.45 + .95 * sunlit);
  float ventralRim = exp(-(1. - v) * 9.0) * .28;
  float coreDepth = sin(v * 3.14159) * (1. - .22 * u);

  // Far flipper (vLayer < .5) sits deeper in the darker water column.
  float layerWeight = mix(.42, 1., vLayer);
  vec3 shadowCol = vec3(.009, .036, .096);
  vec3 skinGlow = vec3(.065, .28, .44) * coreDepth * (.28 + .48 * sunlit)
    + vec3(.22, .68, .88) * dorsalRim * .52
    + vec3(.14, .44, .72) * ventralRim;

  float bodyAlpha = (.40 * coreDepth + .26 * dorsalRim + .14 * ventralRim) * mask * layerWeight * uAlpha;
  vec3 color = mix(shadowCol, skinGlow + shadowCol, clamp(dorsalRim * 1.15 + sunlit * .55 + .22, 0., 1.));
  finalColor = vec4(color * bodyAlpha, clamp(bodyAlpha, 0., .72));
}`;

function evalCubic(points: Curve, t: number): readonly [number, number] {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = points;
  const a = (1 - t) ** 3;
  const b = 3 * (1 - t) ** 2 * t;
  const c = 3 * (1 - t) * t ** 2;
  const d = t ** 3;
  return [a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3];
}

function sampleChain(chains: readonly Curve[], steps: number): readonly (readonly [number, number])[] {
  const out: (readonly [number, number])[] = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps * chains.length;
    const idx = Math.min(chains.length - 1, Math.floor(f));
    const localT = idx === chains.length - 1 && i === steps ? 1 : f - idx;
    out.push(evalCubic(chains[idx]!, localT));
  }
  return out;
}

function buildWhaleBodyMesh() {
  const vertices: BodyVertex[] = [];
  const indices: number[] = [];

  function addStrip(
    top: readonly (readonly [number, number])[],
    bottom: readonly (readonly [number, number])[],
    part: Part,
    layer: number,
  ) {
    const base = vertices.length;
    const cols = top.length - 1;
    for (let i = 0; i <= cols; i++) {
      const u = i / cols;
      const [tx, ty] = top[i]!;
      const [bx, by] = bottom[i]!;
      vertices.push(
        { x: tx, y: ty, u, v: 0, part, layer },
        { x: (tx + bx) * .5, y: (ty + by) * .5, u, v: .5, part, layer },
        { x: bx, y: by, u, v: 1, part, layer },
      );
      if (i < cols) {
        const c0 = base + i * 3;
        const c1 = base + (i + 1) * 3;
        indices.push(c0, c1, c1 + 1, c0, c1 + 1, c0 + 1);
        indices.push(c0 + 1, c1 + 1, c1 + 2, c0 + 1, c1 + 2, c0 + 2);
      }
    }
  }

  // Far pectoral flipper (drawn first so main torso sits cleanly over it).
  addStrip(
    sampleChain([[-.197, .047, -.164, .064, -.023, -.194 * .73, -.017, -.194]], 10),
    sampleChain([[-.134, .039, -.034, .088, -.017 + .033, -.194 * 1.03, -.017, -.194]], 10),
    'farFin', .25,
  );

  // Main torso from rostrum to tail stock.
  const dorsal = sampleChain([
    [-.49, .013, -.485, -.025, -.399, -.082, -.31, -.094],
    [-.31, -.094, -.195, -.120, -.091, -.098, .012, -.066],
    [.012, -.066, .059, -.051, .070, -.075, .089, -.087],
    [.089, -.087, .105, -.089, .094, -.052, .115, -.045],
    [.115, -.045, .215, -.012, .280, -.010, .362, -.020],
  ], 34);
  const ventral = sampleChain([
    [-.49, .013, -.497, .043, -.459, .050, -.418, .066],
    [-.418, .066, -.250, .127, -.083, .131, .106, .067],
    [.106, .067, .210, .046, .278, .017, .362, .020],
  ], 34);
  addStrip(dorsal, ventral, 'body', 1);

  // Upper & lower crescent fluke lobes.
  addStrip(
    sampleChain([[.349, -.019, .391, -.035, .437, -.116, .535, -.108]], 10),
    sampleChain([[.362, .000, .432, -.005, .461, -.002, .535, -.108]], 10),
    'fluke', .92,
  );
  addStrip(
    sampleChain([[.362, .000, .432, .005, .461, -.002, .526, .105]], 10),
    sampleChain([[.349, .019, .412, .050, .446, .103, .526, .105]], 10),
    'fluke', .88,
  );

  // Near pectoral flipper (drawn last on top of ventral body).
  addStrip(
    sampleChain([[-.134, .039, -.034, .088, .044 + .033, .239 * 1.03, .044, .239]], 10),
    sampleChain([[-.197, .047, -.164, .064, -.023, .239 * .73, .044, .239]], 10),
    'nearFin', 1,
  );

  return { vertices, indices };
}

function whaleStars(seed: number) {
  const random = seededRandom(seed);
  const stars: WhaleStar[] = [];
  function point(x: number, y: number, part: Part, light: number, size = 1) {
    stars.push({
      x, y, part, light: light * (.68 + random() * .32),
      radius: size * (.54 + random() ** 2 * .86), phase: random() * Math.PI * 2,
    });
  }

  function curve(points: Curve, count: number, light: number, part: Part = 'body', anchorEvery = 0) {
    for (let i = 0; i < count; i++) {
      const t = (i + random() * .52) / count;
      const [px, py] = evalCubic(points, t);
      const isAnchor = anchorEvery > 0 && i % anchorEvery === 0;
      point(
        px + (random() - .5) * .0038,
        py + (random() - .5) * .0034,
        part,
        isAnchor ? Math.min(1.18, light * 1.32) : light,
        isAnchor ? 1.48 : 1,
      );
    }
  }

  // Rostrum, rising back, dorsal ridge, and tail stock with periodic bright constellation anchor stars.
  curve([-.49, .013, -.485, -.025, -.399, -.082, -.31, -.094], 44, .98, 'body', 11);
  curve([-.31, -.094, -.195, -.120, -.091, -.098, .012, -.066], 45, .94, 'body', 11);
  curve([.012, -.066, .059, -.051, .070, -.075, .089, -.087], 15, .80);
  curve([.089, -.087, .105, -.089, .094, -.052, .115, -.045], 11, .78);
  curve([.115, -.045, .215, -.012, .280, -.010, .362, -.020], 36, .86, 'body', 12);
  curve([.362, .020, .278, .017, .210, .046, .106, .067], 35, .68);
  curve([.106, .067, -.083, .131, -.250, .127, -.418, .066], 56, .74, 'body', 14);
  curve([-.418, .066, -.459, .050, -.497, .043, -.49, .013], 19, .88);
  curve([-.478, .022, -.440, .015, -.400, .030, -.351, .039], 20, .64);
  for (let i = 0; i < 6; i++) {
    const start = -.415 + i * .013;
    curve([start, .043 + i * .004, start + .055, .073, start + .115, .092, start + .190, .100],
      21, .38 - i * .026);
  }

  // Long curved flippers, with the far one submerged in darker water.
  for (const part of ['farFin', 'nearFin'] as const) {
    const far = part === 'farFin';
    const tipX = far ? -.017 : .044;
    const tipY = far ? -.194 : .239;
    const light = far ? .31 : .86;
    curve([-.197, .047, -.164, .064, -.023, tipY * .73, tipX, tipY], 32, light, part, far ? 0 : 10);
    curve([tipX, tipY, tipX + .033, tipY * 1.03, -.034, .088, -.134, .039], 29, light * .88, part);
    curve([-.166, .055, -.131, .051, -.015, tipY * .78, tipX + .011, tipY * .94], 23, light * .50, part);
  }

  // Crescent tail flukes with bright trailing-edge starlight.
  curve([.349, -.019, .391, -.035, .437, -.116, .535, -.108], 30, .92, 'fluke', 10);
  curve([.535, -.108, .513, -.086, .506, -.029, .461, -.002], 25, .82, 'fluke');
  curve([.461, -.002, .499, .018, .501, .082, .526, .105], 21, .76, 'fluke');
  curve([.526, .105, .446, .103, .412, .050, .349, .019], 30, .86, 'fluke', 10);
  curve([.362, .000, .432, -.017, .461, -.055, .506, -.094], 18, .42, 'fluke');
  curve([.362, .000, .432, .015, .471, .046, .504, .082], 18, .38, 'fluke');

  // Subtle internal constellation stardust and luminous eye.
  for (let i = 0; i < 650; i++) {
    const x = -.470 + random() * .819;
    const broad = Math.max(0, 1 - ((x + .217) / .36) ** 2);
    const y = .014 + (random() * 2 - 1) * (.014 + .092 * broad);
    point(x, y, 'body', .16 + .25 * random() ** 2, .94);
  }
  point(-.379, .016, 'body', 1.15, 2.05);
  return stars;
}

function deformPoint(
  px: number, py: number, part: Part,
  stroke: number, fluke: number, bank: number, finBend: number,
): readonly [number, number] {
  let dx = px;
  let dy = py;
  const tail = easedRange(dx, -.14, .36);
  const tailWave = .067 * tail * Math.sin(stroke - tail * 1.05);
  dy += tailWave;
  dx -= tail * .012 * (1 - Math.cos(stroke - tail * .8));
  if (part === 'fluke') {
    dy = py * (.79 + .21 * Math.cos(stroke - .8)) + .067 * fluke;
    dx += py * (.27 * fluke + bank);
  } else if (part !== 'body') {
    const fin = part === 'nearFin' ? finBend : -finBend;
    const reach = dy - .04;
    dx += reach * (.19 * fin + bank * .54);
    dy = .04 + reach * (.90 + .10 * fin + bank * (part === 'nearFin' ? .21 : -.21));
  } else {
    dy *= 1 + bank * .24;
  }
  return [dx, dy];
}

export function createWhale(context: SceneContext) {
  const stars = whaleStars(context.seed ^ 0x4131);
  const bubbleRandom = seededRandom(context.seed ^ 0x7b91);
  const bubbles = Array.from({ length: 24 }, (_, i) => ({
    origin: i < 16 ? 'fluke' : 'fin',
    phase: bubbleRandom(),
    rate: .19 + bubbleRandom() * .16,
    driftX: .06 + bubbleRandom() * .26,
    riseY: .11 + bubbleRandom() * .19,
    sway: (bubbleRandom() - .5) * .045,
    size: .46 + bubbleRandom() * .74,
    light: .30 + bubbleRandom() * .42,
  }));

  const bodyDef = buildWhaleBodyMesh();
  const bodyPos = new Float32Array(bodyDef.vertices.length * 2);
  const bodyUV = new Float32Array(bodyDef.vertices.length * 2);
  const bodyLayer = new Float32Array(bodyDef.vertices.length);
  for (const [i, v] of bodyDef.vertices.entries()) {
    bodyUV[i * 2] = v.u;
    bodyUV[i * 2 + 1] = v.v;
    bodyLayer[i] = v.layer;
  }
  const bodyPosBuf = new Buffer({ data: bodyPos, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
  const bodyGeom = new Geometry({
    attributes: {
      aPosition: { buffer: bodyPosBuf, format: 'float32x2' },
      aUV: { buffer: bodyUV, format: 'float32x2' },
      aLayer: { buffer: bodyLayer, format: 'float32' },
    },
    indexBuffer: new Uint16Array(bodyDef.indices),
  });
  const resolution = new Float32Array(2);
  const bodyUniforms = new UniformGroup({
    uAlpha: { type: 'f32', value: 0 },
    uTime: { type: 'f32', value: 0 },
    uViewport: { type: 'vec2<f32>', value: resolution },
  });
  const bodyShader = Shader.from({ gl: { vertex: BODY_VERTEX, fragment: BODY_FRAGMENT }, resources: { uniforms: bodyUniforms } });
  context.own({ dispose() { bodyGeom.destroy(true); bodyShader.destroy(); } });
  const bodyMesh = new Mesh({ geometry: bodyGeom, shader: bodyShader, eventMode: 'none', visible: false });

  const dots = createAnimalStars(context, stars.length + bubbles.length, [.26, .79, .96]);
  const view = new Container({ eventMode: 'none' });
  view.addChild(bodyMesh, dots.view);

  return {
    view,
    update(viewport: Viewport, time: number, reveal: number, departure: number, quality: Quality) {
      const { width, height, mobile } = viewport;
      const phase = ((time + (mobile ? 19.4 : 14)) % 43) / 43;
      const size = Math.min(width * (mobile ? .78 : .52), height * .75);
      const stroke = time * 1.47;
      const fluke = Math.sin(stroke - 1.05);
      const exit = easedRange(departure, .03, .89);
      const x = width + size * .67 - phase * (width + size * 1.34)
        + size * .020 * Math.sin(stroke - .54) - exit * width * .32;
      const y = height * ((mobile ? .310 : .349) - .078 * Math.sin(phase * Math.PI)
        + .035 * Math.sin(phase * Math.PI * 2) + .009 * Math.sin(stroke - .28) + exit * .10);
      const visibility = reveal * (1 - easedRange(departure, .13, .64));
      const pitch = .172 * Math.cos(phase * Math.PI) + .040 * Math.cos(stroke - .3);
      const bank = .24 * Math.sin(time * .53) + .11 * Math.sin(stroke);
      const sinPitch = Math.sin(pitch);
      const cosPitch = Math.cos(pitch);
      const finBend = Math.sin(stroke + .64);
      const onScreen = visibility > .001 && x > -size * .57 && x < width + size * .56;

      bodyMesh.visible = onScreen;
      if (onScreen) {
        for (const [i, v] of bodyDef.vertices.entries()) {
          const [dx, dy] = deformPoint(v.x, v.y, v.part, stroke, fluke, bank, finBend);
          bodyPos[i * 2] = x + (dx * cosPitch - dy * sinPitch) * size;
          bodyPos[i * 2 + 1] = y + (dx * sinPitch + dy * cosPitch) * size;
        }
        bodyPosBuf.update();
        bodyMesh.boundsArea = new Rectangle(0, 0, width, height);
        resolution[0] = width;
        resolution[1] = height;
        bodyUniforms.uniforms.uAlpha = visibility;
        bodyUniforms.uniforms.uTime = time;
      }

      dots.begin();
      if (onScreen) {
        for (const [index, point] of stars.entries()) {
          if (quality === 'economy' && index % 3 === 2 && point.light < .35) continue;
          const [dx, dy] = deformPoint(point.x, point.y, point.part, stroke, fluke, bank, finBend);
          const sparkle = .84 + .16 * Math.sin(point.phase + time * 1.8);
          const radius = point.radius * (mobile ? .96 : 1.28);
          dots.dot(x + (dx * cosPitch - dy * sinPitch) * size,
            y + (dx * sinPitch + dy * cosPitch) * size,
            radius, visibility * point.light * sparkle);
        }

        // Delicate rising star-bubbles shed gently from the sweeping fluke and pectoral flipper.
        const [flukeX, flukeY] = deformPoint(.50, 0, 'fluke', stroke, fluke, bank, finBend);
        const [finX, finY] = deformPoint(.02, .21, 'nearFin', stroke, fluke, bank, finBend);
        const bubbleCount = quality === 'economy' ? 12 : bubbles.length;
        for (let i = 0; i < bubbleCount; i++) {
          const b = bubbles[i]!;
          const cycle = b.phase + time * b.rate;
          const age = cycle - Math.floor(cycle);
          const fade = easedRange(age, 0, .16) * (1 - easedRange(age, .45, 1));
          if (fade < .01) continue;
          const ox = b.origin === 'fluke' ? flukeX : finX;
          const oy = b.origin === 'fluke' ? flukeY : finY;
          const bx = ox + age * b.driftX + Math.sin(age * 6. + b.phase * 9.) * b.sway;
          const by = oy - age * b.riseY;
          dots.dot(
            x + (bx * cosPitch - by * sinPitch) * size,
            y + (bx * sinPitch + by * cosPitch) * size,
            b.size * (mobile ? .90 : 1.12) * (.75 + .45 * age),
            visibility * b.light * fade,
          );
        }
      }
      dots.end(viewport, time);
      return { x, y, visibility, fluke, pitch };
    },
  };
}
