import { Buffer, BufferUsage, Container, Geometry, Mesh, Rectangle, Shader, UniformGroup } from 'pixi.js';
import type { SceneContext, Viewport } from '../../engine/contracts.ts';
import { seededRandom } from '../galaxy/galaxy.ts';
import { easedRange, type solarLayout } from './eclipse.ts';

const starPalette: readonly (readonly [number, number, number])[] = [
  [.64, .82, 1.],
  [.76, .86, 1.],
  [.91, .95, 1.],
  [.61, .70, .98],
];
const BASE_TILT = 7 * Math.PI / 180;
const CANOPY_COLS = 48;
const CANOPY_ROWS = 4;
const MAX_STAR_QUADS = 360;
const MAX_RAIN_QUADS = 640;

const CANOPY_VERTEX = `#version 300 es
precision highp float;
in vec2 aPosition;
in vec2 aUV;
in float aReveal;
out vec2 vUV;
out float vReveal;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

void main() {
  vUV = aUV;
  vReveal = aReveal;
  vec3 screen = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.);
  gl_Position = vec4(screen.xy, 0., 1.);
}`;

const CANOPY_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUV;
in float vReveal;
out vec4 finalColor;
uniform float uLight;
uniform float uRain;
uniform float uTime;

// Curved constellation rib coordinate converging gracefully toward the apex.
float ribLine(float u, float v, float target) {
  float center = target * pow(max(v, .001), .72);
  float dist = abs(u - center);
  float width = mix(.0055, .0085, v);
  return exp(-pow(dist / width, 2.)) * smoothstep(.01, .16, v);
}

void main() {
  if (uLight < .004 || vReveal < .004) discard;
  float u = vUV.x;
  float v = vUV.y;
  float absU = abs(u);

  // Ethereal celestial-silk body with soft curvature sheen and smooth edge taper.
  float sideFeather = 1. - smoothstep(.93, 1., absU);
  float topEdge = exp(-v * 11.5);
  float hemEdge = exp(-(1. - v) * 16.5);
  float bodyVeil = (.058 + .046 * (1. - absU * .65) * sin(v * 3.14159)) * sideFeather;

  // Five glowing silk ribs radiating from the apex to the scallop cusps.
  float ribs = ribLine(u, v, 0.) * .88
    + (ribLine(u, v, -.5) + ribLine(u, v, .5)) * .78
    + (ribLine(u, v, -.975) + ribLine(u, v, .975)) * .52;

  // Underside reflection catching sapphire starlight from the Moravian star below.
  float breath = .90 + .10 * cos(uTime * 1.34);
  float underBounce = exp(-u * u * 3.1) * smoothstep(.14, .98, v) * breath;

  // Delicate liquid-starlight shimmer gliding outward along the upper crown during rain.
  float flowWave = .5 + .5 * sin(absU * 15. - uTime * 3.4);
  float flowFine = .5 + .5 * sin(absU * 29. - uTime * 5.2 + 1.4);
  float rainSheen = uRain * exp(-v * 9.5) * (.32 + .46 * pow(flowWave, 2.2) + .22 * pow(flowFine, 3.)) * sideFeather;

  // Subtle translucent silk ribbing texture between panels.
  float scallopPanel = pow(abs(sin(u * 6.28318)), .65);
  float panelSheen = .032 * scallopPanel * smoothstep(.12, .85, v) * sideFeather;

  vec3 silkColor = vec3(.42, .67, 1.) * (bodyVeil + panelSheen)
    + vec3(.16, .48, 1.) * underBounce * .27
    + vec3(.72, .87, 1.) * (topEdge * .26 + hemEdge * .19 + ribs * .24)
    + vec3(.82, .92, 1.) * rainSheen * .34;

  // Micro-dither eliminates dark-blue banding on 8-bit displays.
  float dither = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
  vec3 mapped = max(vec3(0.), 1. - exp(-silkColor * 1.35) + dither);
  float alpha = clamp((bodyVeil + panelSheen + underBounce * .16 + topEdge * .28 + hemEdge * .20 + ribs * .26 + rainSheen * .36) * uLight * vReveal, 0., 1.);
  finalColor = vec4(mapped * uLight * vReveal, alpha);
}`;

const SHELTER_VERTEX = `#version 300 es
precision highp float;
in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

void main() {
  vUV = aUV;
  vec3 screen = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.);
  gl_Position = vec4(screen.xy, 0., 1.);
}`;

const SHELTER_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 finalColor;
uniform float uAlpha;
uniform float uTime;

void main() {
  if (uAlpha < .004) discard;
  vec2 p = vUV * 2. - 1.;
  // Soft protective dome pocket tucked beneath the canopy, tapering cleanly before outer space.
  float radial = length(vec2(p.x * 1.15, (p.y + .18) * 1.05));
  if (radial > 1.) discard;
  float breath = .92 + .08 * sin(uTime * 1.1);
  float pocket = exp(-radial * radial * 4.2) * (1. - smoothstep(.55, 1., radial));
  float domeArch = smoothstep(-1., -.05, p.y) * (1. - smoothstep(.45, 1., p.y));
  float glow = pocket * domeArch * breath * uAlpha;
  vec3 tint = mix(vec3(.16, .42, .88), vec3(.52, .76, 1.), smoothstep(.7, 0., radial));
  finalColor = vec4(tint * glow, glow);
}`;

const OPTICAL_VERTEX = `#version 300 es
precision highp float;
in vec2 aPosition;
in vec2 aUV;
in vec4 aColor;
in float aKind;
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

const OPTICAL_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUV;
in vec4 vColor;
flat in float vKind;
out vec4 finalColor;

void main() {
  if (vColor.a < .003) discard;
  vec2 p = vUV * 2. - 1.;

  if (vKind > 2.5) {
    // Kind 3: Slender gossamer silver-blue rain needle (delicate luminous head -> silky fading tail).
    float across = abs(p.y);
    float core = exp(-across * across * 30.);
    float halo = exp(-across * across * 5.2) * .26;
    float along = smoothstep(-1., .74, p.x);
    float tail = pow(along, 2.0) * (1. - smoothstep(.86, 1., p.x));
    float head = exp(-pow((p.x - .82) * 6.4, 2.) - across * across * 18.) * .72;
    float energy = ((core + halo) * tail + head) * vColor.a;
    vec3 col = mix(vColor.rgb, vec3(.88, .95, 1.), clamp(core * .28 + head * .52, 0., 1.));
    vec3 mapped = 1. - exp(-col * energy * 1.25);
    finalColor = vec4(mapped, clamp(energy, 0., 1.));
    return;
  }

  if (vKind > 1.5) {
    // Kind 2: Continuous gossamer hairline filament (handle, crown/hem silk accent).
    float across = abs(p.y);
    float endCap = 1. - smoothstep(.88, 1., abs(p.x));
    float line = (exp(-across * across * 18.) + exp(-across * across * 3.5) * .30) * endCap;
    float energy = line * vColor.a;
    vec3 col = mix(vColor.rgb, vec3(.95, .98, 1.), exp(-across * across * 24.) * .5);
    finalColor = vec4(col * energy, clamp(energy, 0., 1.));
    return;
  }

  float r = length(p);
  if (r > 1.) discard;

  if (vKind > .5) {
    // Kind 1: Optical 4-point diffraction star-glint (apex, tips, rain impact sparkles).
    vec2 a = abs(p);
    float spikes = exp(-(a.y * 24. + a.x * 3.2)) + exp(-(a.x * 24. + a.y * 3.2));
    float core = exp(-r * r * 42.) * 1.25 + exp(-r * r * 8.5) * .34;
    float edge = 1. - smoothstep(.52, 1., r);
    float energy = (core + spikes * .74 * edge) * vColor.a;
    vec3 col = mix(vColor.rgb, vec3(.97, .99, 1.), clamp(core * .85, 0., 1.));
    vec3 mapped = 1. - exp(-col * energy * 1.45);
    finalColor = vec4(mapped, clamp(energy, 0., 1.));
    return;
  }

  // Kind 0: Three-tier optical star pearl (white-hot core + colored mid halo + whisper scatter).
  float edge = max(fwidth(r) * .5, .03);
  float core = 1. - smoothstep(.18 - edge, .18 + edge, r);
  float halo = exp(-r * r * 6.8) * .48 * (1. - smoothstep(.72, 1., r));
  float energy = (core * 1.05 + halo) * vColor.a;
  vec3 col = mix(vColor.rgb, vec3(.96, .99, 1.), core * .72);
  finalColor = vec4(col * energy, clamp(energy, 0., 1.));
}`;

function umbrellaShape(sun: ReturnType<typeof solarLayout>, q: number, mobile: boolean, closing: number, time: number) {
  const radius = sun.radius;
  const lift = easedRange(q, .10, .32) * (1 - easedRange(closing, .62, 1));
  const rightOpen = easedRange(q, .21, .62) * (1 - easedRange(closing, 0, .68));
  const leftOpen = easedRange(q, .32, .70) * (1 - easedRange(closing, .10, .76));
  const open = (rightOpen + leftOpen) * .5;
  const flex = easedRange(q, .61, .68) * (1 - easedRange(q, .68, .82));
  const span = radius * (mobile ? 1.54 : 1.49);
  const sway = open * (1 - closing) * .0055 * Math.sin(time * .82);
  const angle = BASE_TILT + sway;
  return {
    x: sun.x + radius * (.03 + .045 * lift),
    y: sun.y - radius * (2.54 + .24 * lift),
    left: span * (.09 + .91 * leftOpen + .032 * flex),
    right: span * (.09 + .91 * rightOpen + .032 * flex),
    depth: radius * (1.02 - .23 * open - .074 * flex),
    stem: radius * (.60 + .63 * lift),
    hook: radius * .14 * lift,
    cosTilt: Math.cos(angle),
    sinTilt: Math.sin(angle),
    lift, leftOpen, rightOpen, open, flex, radius,
    foldLight: .82 * easedRange(closing, 0, .43),
    handleFade: 1 - easedRange(closing, .58, 1),
  };
}
type Umbrella = ReturnType<typeof umbrellaShape>;

function rotate(shape: Umbrella, x: number, y: number) {
  return {
    x: shape.x + x * shape.cosTilt - y * shape.sinTilt,
    y: shape.y + x * shape.sinTilt + y * shape.cosTilt,
  };
}

function canopyX(shape: Umbrella, u: number) {
  return u * (u < 0 ? shape.left : shape.right);
}

function crown(shape: Umbrella, u: number) {
  return rotate(shape, canopyX(shape, u), shape.depth * (.80 * u ** 2 + .20 * u ** 4));
}

function hem(shape: Umbrella, u: number) {
  const scallop = Math.sin(2 * Math.PI * (u + 1)) ** 2;
  return rotate(shape, canopyX(shape, u), shape.depth - shape.radius * .12 * scallop);
}

function contactAt(shape: Umbrella, x: number, edge: number) {
  let start = Math.min(0, edge);
  let end = Math.max(0, edge);
  for (let step = 0; step < 10; step++) {
    const middle = (start + end) / 2;
    if (crown(shape, middle).x < x) start = middle;
    else end = middle;
  }
  return (start + end) / 2;
}

function createOpticalBatch(context: SceneContext, capacity: number) {
  const positions = new Float32Array(capacity * 8);
  const uvs = new Float32Array(capacity * 8);
  const colors = new Float32Array(capacity * 16);
  const kinds = new Float32Array(capacity * 4);
  const indices = new Uint16Array(capacity * 6);
  for (let i = 0; i < capacity; i++) {
    uvs.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8);
    const v = i * 4;
    indices.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
  }
  const posBuf = new Buffer({ data: positions, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
  const colBuf = new Buffer({ data: colors, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
  const kindBuf = new Buffer({ data: kinds, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
  const geometry = new Geometry({
    attributes: {
      aPosition: { buffer: posBuf, format: 'float32x2' },
      aUV: { buffer: uvs, format: 'float32x2' },
      aColor: { buffer: colBuf, format: 'float32x4' },
      aKind: { buffer: kindBuf, format: 'float32' },
    },
    indexBuffer: indices,
  });
  const shader = Shader.from({ gl: { vertex: OPTICAL_VERTEX, fragment: OPTICAL_FRAGMENT } });
  context.own({ dispose() { geometry.destroy(true); shader.destroy(); } });
  const mesh = new Mesh({ geometry, shader, blendMode: 'add', eventMode: 'none' });
  let count = 0;

  function begin() { count = 0; }

  function quad(
    x0: number, y0: number, x1: number, y1: number,
    x2: number, y2: number, x3: number, y3: number,
    color: readonly [number, number, number], alpha: number, kind: number,
  ) {
    if (alpha <= .004 || count >= capacity) return;
    const i = count++;
    positions.set([x0, y0, x1, y1, x2, y2, x3, y3], i * 8);
    const a = Math.max(0, Math.min(1, alpha));
    for (let j = 0; j < 4; j++) {
      colors.set([color[0], color[1], color[2], a], i * 16 + j * 4);
      kinds[i * 4 + j] = kind;
    }
  }

  function star(x: number, y: number, radius: number, color: readonly [number, number, number], alpha: number, glint = false) {
    const r = radius * (glint ? 6.2 : 3.4);
    quad(x - r, y - r, x + r, y - r, x + r, y + r, x - r, y + r, color, alpha, glint ? 1 : 0);
  }

  function segment(
    x0: number, y0: number, x1: number, y1: number,
    halfWidth: number, color: readonly [number, number, number], alpha: number, kind: 2 | 3,
  ) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < .25) return;
    const nx = -dy / len * halfWidth;
    const ny = dx / len * halfWidth;
    // u = 0 at (x0, y0) tail -> u = 1 at (x1, y1) head.
    quad(
      x0 - nx, y0 - ny,
      x1 - nx, y1 - ny,
      x1 + nx, y1 + ny,
      x0 + nx, y0 + ny,
      color, alpha, kind,
    );
  }

  function end(viewport: Viewport) {
    mesh.visible = count > 0;
    if (!mesh.visible) return;
    mesh.boundsArea = new Rectangle(0, 0, viewport.width, viewport.height);
    geometry.indexCount = count * 6;
    posBuf.update(count * 8 * Float32Array.BYTES_PER_ELEMENT);
    colBuf.update(count * 16 * Float32Array.BYTES_PER_ELEMENT);
    kindBuf.update(count * 4 * Float32Array.BYTES_PER_ELEMENT);
  }

  return { mesh, begin, star, segment, end };
}

export function createUmbrella(context: SceneContext) {
  const view = new Container({ eventMode: 'none' });
  const rainView = new Container({ eventMode: 'none' });

  // 1. Soft protective atmosphere tucked directly beneath the canopy dome.
  const shelterPos = new Float32Array(8);
  const shelterPosBuf = new Buffer({ data: shelterPos, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
  const shelterGeom = new Geometry({
    attributes: {
      aPosition: { buffer: shelterPosBuf, format: 'float32x2' },
      aUV: { buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: 'float32x2' },
    },
    indexBuffer: new Uint16Array([0, 1, 2, 0, 2, 3]),
  });
  const shelterUniforms = new UniformGroup({
    uAlpha: { type: 'f32', value: 0 },
    uTime: { type: 'f32', value: 0 },
  });
  const shelterShader = Shader.from({ gl: { vertex: SHELTER_VERTEX, fragment: SHELTER_FRAGMENT }, resources: { uniforms: shelterUniforms } });
  const shelterMesh = new Mesh({ geometry: shelterGeom, shader: shelterShader, blendMode: 'add', eventMode: 'none', visible: false });

  // 2. Translucent star-silk canopy surface spanning crown (v = 0) to scalloped hem (v = 1).
  const vertexCount = (CANOPY_COLS + 1) * (CANOPY_ROWS + 1);
  const canopyPos = new Float32Array(vertexCount * 2);
  const canopyUV = new Float32Array(vertexCount * 2);
  const canopyReveal = new Float32Array(vertexCount);
  const canopyIndices: number[] = [];
  for (let row = 0; row <= CANOPY_ROWS; row++) {
    const v = row / CANOPY_ROWS;
    for (let col = 0; col <= CANOPY_COLS; col++) {
      const idx = row * (CANOPY_COLS + 1) + col;
      canopyUV[idx * 2] = col / CANOPY_COLS * 2 - 1;
      canopyUV[idx * 2 + 1] = v;
      if (row < CANOPY_ROWS && col < CANOPY_COLS) {
        const nextRow = idx + CANOPY_COLS + 1;
        canopyIndices.push(idx, idx + 1, nextRow + 1, idx, nextRow + 1, nextRow);
      }
    }
  }
  const canopyPosBuf = new Buffer({ data: canopyPos, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
  const canopyRevBuf = new Buffer({ data: canopyReveal, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
  const canopyGeom = new Geometry({
    attributes: {
      aPosition: { buffer: canopyPosBuf, format: 'float32x2' },
      aUV: { buffer: canopyUV, format: 'float32x2' },
      aReveal: { buffer: canopyRevBuf, format: 'float32' },
    },
    indexBuffer: new Uint16Array(canopyIndices),
  });
  const canopyUniforms = new UniformGroup({
    uLight: { type: 'f32', value: 0 },
    uRain: { type: 'f32', value: 0 },
    uTime: { type: 'f32', value: 0 },
  });
  const canopyShader = Shader.from({ gl: { vertex: CANOPY_VERTEX, fragment: CANOPY_FRAGMENT }, resources: { uniforms: canopyUniforms } });
  const canopyMesh = new Mesh({ geometry: canopyGeom, shader: canopyShader, blendMode: 'add', eventMode: 'none', visible: false });

  context.own({
    dispose() {
      shelterGeom.destroy(true);
      shelterShader.destroy();
      canopyGeom.destroy(true);
      canopyShader.destroy();
    },
  });

  // 3. Optical star nodes, luminous hairline outlines & graceful J-hook handle.
  const starBatch = createOpticalBatch(context, MAX_STAR_QUADS);
  // 4. Silky tapered rain streaks, canopy impact ripples & tip teardrops.
  const rainBatch = createOpticalBatch(context, MAX_RAIN_QUADS);

  view.addChild(shelterMesh, canopyMesh, starBatch.mesh);
  rainView.addChild(rainBatch.mesh);

  const random = seededRandom(20261124);
  const drops = Array.from({ length: 128 }, () => {
    const depth = random();
    return {
      lane: random() * 2 - 1,
      depth,
      rate: .34 + depth * .30 + random() * .10,
      phase: random(),
      opacity: .26 + depth * .54 + random() * .16,
      size: .68 + depth * .72,
      length: 17 + depth * 26 + random() * 8,
      hue: random(),
    };
  });
  const lights = Array.from({ length: 64 }, () => ({
    offset: (random() - .5) * .88,
    size: .52 + random() * .74,
    shine: .34 + random() * .66,
    phase: random() * Math.PI * 2,
    color: starPalette[Math.floor(random() * starPalette.length)]!,
  }));

  function updateCanopy(shape: Umbrella, light: number, rain: number, time: number, viewport: Viewport) {
    view.visible = light >= .006;
    if (!view.visible) return;

    // Update sheltered pocket glow tucked right beneath the umbrella dome.
    const pocketAlpha = light * shape.open * .19;
    shelterMesh.visible = pocketAlpha > .004;
    if (shelterMesh.visible) {
      const halfW = Math.max(shape.left, shape.right) * 1.08;
      const top = rotate(shape, 0, shape.depth * .08);
      const bottomY = top.y + shape.radius * 2.15;
      shelterPos.set([
        top.x - halfW, top.y - shape.radius * .12,
        top.x + halfW, top.y - shape.radius * .12,
        top.x + halfW, bottomY,
        top.x - halfW, bottomY,
      ]);
      shelterPosBuf.update();
      shelterMesh.boundsArea = new Rectangle(0, 0, viewport.width, viewport.height);
      shelterUniforms.uniforms.uAlpha = pocketAlpha;
      shelterUniforms.uniforms.uTime = time;
    }

    // Update translucent star-silk canopy surface vertices.
    canopyMesh.visible = light > .006 && (shape.open > .01 || shape.foldLight > .01);
    if (canopyMesh.visible) {
      for (let col = 0; col <= CANOPY_COLS; col++) {
        const u = col / CANOPY_COLS * 2 - 1;
        const side = u < 0 ? shape.leftOpen : shape.rightOpen;
        const rev = Math.max(shape.foldLight, easedRange(side, .05, .64));
        const topPt = crown(shape, u);
        const botPt = hem(shape, u);
        for (let row = 0; row <= CANOPY_ROWS; row++) {
          const v = row / CANOPY_ROWS;
          const idx = row * (CANOPY_COLS + 1) + col;
          canopyPos[idx * 2] = topPt.x + (botPt.x - topPt.x) * v;
          canopyPos[idx * 2 + 1] = topPt.y + (botPt.y - topPt.y) * v;
          canopyReveal[idx] = rev;
        }
      }
      canopyPosBuf.update();
      canopyRevBuf.update();
      canopyMesh.boundsArea = new Rectangle(0, 0, viewport.width, viewport.height);
      Object.assign(canopyUniforms.uniforms, { uLight: light, uRain: rain, uTime: time });
    }

    // Build luminous hairline outlines, optical star nodes, and graceful J-hook handle.
    starBatch.begin();
    const pointScale = viewport.mobile ? .94 : 1.06;
    const crownTint: readonly [number, number, number] = [.78, .89, 1.];
    const hemTint: readonly [number, number, number] = [.66, .81, 1.];
    const handleTint: readonly [number, number, number] = [.74, .87, 1.];

    // Gossamer glowing hairlines along crown and scalloped hem.
    const outlineSteps = viewport.mobile ? 28 : 40;
    for (let i = 0; i < outlineSteps; i++) {
      const u0 = i / outlineSteps * 2 - 1;
      const u1 = (i + 1) / outlineSteps * 2 - 1;
      const midU = (u0 + u1) * .5;
      const side = midU < 0 ? shape.leftOpen : shape.rightOpen;
      const revealed = Math.max(shape.foldLight, easedRange(side, .04, .58));
      if (revealed < .01) continue;
      const c0 = crown(shape, u0), c1 = crown(shape, u1);
      starBatch.segment(c0.x, c0.y, c1.x, c1.y, 2.2 * pointScale, crownTint, light * .52 * revealed, 2);
      const h0 = hem(shape, u0), h1 = hem(shape, u1);
      starBatch.segment(h0.x, h0.y, h1.x, h1.y, 1.7 * pointScale, hemTint, light * .36 * revealed, 2);
    }

    // Optical star pearls distributed along crown and scalloped hem.
    function drawOutlineStars(curve: typeof crown, count: number, strength: number, size: number, offset: number) {
      for (let i = 1; i < count; i++) {
        const point = lights[(i + offset) % lights.length]!;
        const u = (i + point.offset) / count * 2 - 1;
        const side = u < 0 ? shape.leftOpen : shape.rightOpen;
        const revealed = Math.max(shape.foldLight, easedRange(side, .04 + .18 * (1 - point.shine), .61));
        const twinkle = .82 + .18 * Math.sin(time * 1.45 + point.phase);
        const position = curve(shape, u);
        starBatch.star(position.x, position.y,
          point.size * size * pointScale, point.color, light * strength * point.shine * revealed * twinkle);
      }
    }
    drawOutlineStars(crown, viewport.mobile ? 41 : 59, .96, 1.18, 0);
    drawOutlineStars(hem, viewport.mobile ? 33 : 47, .76, 1.02, 25);

    // Subtle finial tip above crown apex + graceful glowing J-hook handle.
    const handleLight = easedRange(shape.lift, 0, .46) * shape.handleFade;
    if (handleLight > .006) {
      const finialTop = rotate(shape, 0, -shape.radius * .14 * shape.lift);
      starBatch.segment(finialTop.x, finialTop.y, shape.x, shape.y, 1.65 * pointScale, crownTint, handleLight * .64, 2);

      const hookLength = shape.hook * Math.PI;
      const totalLength = shape.stem + hookLength;
      const segs = 22;
      let prev = rotate(shape, 0, 0);
      for (let i = 1; i <= segs; i++) {
        const p = i / segs;
        const dist = p * totalLength;
        const angle = shape.hook > 0 ? Math.max(0, dist - shape.stem) / shape.hook : 0;
        const next = rotate(shape, shape.hook * (1 - Math.cos(angle)),
          Math.min(dist, shape.stem) + shape.hook * Math.sin(angle));
        // Gently brighter near the canopy junction and along the J-hook curve.
        const hookAccent = dist > shape.stem ? 1.18 : 1.;
        starBatch.segment(prev.x, prev.y, next.x, next.y, 1.85 * pointScale, handleTint,
          handleLight * (.56 - .10 * p) * hookAccent, 2);
        prev = next;
      }

      // Luminous starlight pearls along the handle and hook tip.
      const pearlCount = viewport.mobile ? 18 : 25;
      for (let i = 1; i <= pearlCount; i++) {
        const point = lights[(i + 13) % lights.length]!;
        const p = Math.min(1, (i + point.offset * .6) / pearlCount);
        const dist = p * totalLength;
        const angle = shape.hook > 0 ? Math.max(0, dist - shape.stem) / shape.hook : 0;
        const pos = rotate(shape, shape.hook * (1 - Math.cos(angle)),
          Math.min(dist, shape.stem) + shape.hook * Math.sin(angle));
        const twinkle = .84 + .16 * Math.sin(time * 1.2 + point.phase);
        starBatch.star(pos.x, pos.y, point.size * .92 * pointScale, point.color,
          handleLight * point.shine * (.86 - .16 * p) * twinkle);
      }
      starBatch.star(prev.x, prev.y, 1.15 * pointScale, [.88, .94, 1.], handleLight * .82);
    }

    // Hero 4-point diffraction stars at both umbrella tips, interior cusps, and crown apex.
    for (const cusp of [-.5, 0, .5]) {
      const side = cusp < 0 ? shape.leftOpen : cusp > 0 ? shape.rightOpen : shape.open;
      const rev = Math.max(shape.foldLight, easedRange(side, .12, .72));
      const pt = hem(shape, cusp);
      starBatch.star(pt.x, pt.y, 1.05 * pointScale, [.82, .91, 1.], light * .70 * rev);
    }
    for (const edge of [-1, 1]) {
      const side = edge < 0 ? shape.leftOpen : shape.rightOpen;
      const tip = crown(shape, edge);
      const tipBreath = .86 + .14 * Math.sin(time * 1.8 + edge);
      starBatch.star(tip.x, tip.y, 1.38 * pointScale, [.84, .93, 1.],
        light * .90 * easedRange(side, .04, .7) * tipBreath, true);
    }
    starBatch.star(shape.x, shape.y, 1.75 * pointScale, [.92, .96, 1.],
      light * (.94 + .06 * Math.sin(time * 1.5)), true);

    starBatch.end(viewport);
  }

  function updateRain(shape: Umbrella, light: number, reach: number, time: number, viewport: Viewport, draining: number) {
    rainBatch.begin();
    let diverted = 0;
    let dripping = 0;
    if (light < .006) {
      rainBatch.end(viewport);
      return { diverted, dripping };
    }

    const count = viewport.mobile ? 68 : drops.length;
    const spread = Math.min(viewport.width * .48, shape.radius * 6.8);
    const leftTip = crown(shape, -1);
    const rightTip = crown(shape, 1);
    const scale = viewport.mobile ? .92 : 1.04;

    for (let i = 0; i < count; i++) {
      const drop = drops[i]!;
      const cycle = drop.phase + time * drop.rate;
      const p = cycle - Math.floor(cycle);
      const rainFront = easedRange(p, draining * 1.2, draining * 1.2 + .045 + draining * .08);
      const opacity = light * drop.opacity * rainFront
        * (1 - easedRange(p, .91, 1)) * (1 - easedRange(p, reach - .14, reach));
      const y = p * (viewport.height + 56) - 28;
      const laneX = shape.x + drop.lane * spread;
      const edge = drop.lane < 0 ? -1 : 1;
      const side = edge < 0 ? shape.leftOpen : shape.rightOpen;
      const tip = edge < 0 ? leftTip : rightTip;
      const across = (laneX - shape.x) / (tip.x - shape.x);
      const diversion = easedRange(side, .18, .88) * (1 - easedRange(across, .94, 1));
      const contactU = diversion > 0 ? contactAt(shape, laneX, edge) : edge;
      const contactPt = crown(shape, contactU);
      const contact = contactPt.y;
      const slideEnd = contact + shape.radius * (.17 + .49 * (1 - Math.abs(contactU)));
      if (diversion > .9) diverted++;
      if (opacity <= .006) continue;

      const color: readonly [number, number, number] = drop.hue > .72
        ? [.66, .74, 1.]
        : drop.hue > .28 ? [.52, .77, 1.] : [.74, .88, 1.];
      const streakLen = (drop.length + 4) * scale;
      const halfW = (.90 + drop.size * .72) * scale;

      function samplePoint(yy: number) {
        let px = laneX - Math.min(0, yy - contact) * .092;
        let py = yy;
        let boost = 1;
        if (diversion > 0 && yy >= contact) {
          const travel = easedRange(yy, contact, slideEnd);
          const runoffU = contactU + (edge - contactU) * travel;
          const spill = Math.max(0, yy - slideEnd);
          const runoff = crown(shape, runoffU);
          const runoffX = runoff.x + edge * Math.min(shape.radius * .24, spill * .13);
          px += (runoffX - px) * diversion;
          py += (runoff.y + spill - py) * diversion;
          const tipLight = easedRange(travel, .70, 1) * (1 - easedRange(spill, 0, 14));
          boost += tipLight * .75;
        }
        return { x: px, y: py, boost };
      }

      if (diversion > .05 && y >= contact && y < slideEnd + streakLen) {
        // Curved liquid-starlight runoff hugging the umbrella crown, then releasing off the tip.
        const segs = 3;
        let prev = samplePoint(y - streakLen);
        for (let s = 1; s <= segs; s++) {
          const curr = samplePoint(y - streakLen * (1 - s / segs));
          const fade = (.35 + .65 * (s / segs)) * opacity * curr.boost;
          rainBatch.segment(prev.x, prev.y, curr.x, curr.y, halfW * (.85 + .22 * (s / segs)), color, fade, 3);
          prev = curr;
        }

        // Brief silver-white impact star-glint & micro-splash right where rain strikes the canopy.
        const impactAge = y - contact;
        if (diversion > .65 && impactAge >= 0 && impactAge < 24) {
          const flash = (1 - impactAge / 24) * easedRange(impactAge, 0, 3.5);
          rainBatch.star(contactPt.x, contactPt.y, (1.15 + drop.size * .45) * scale,
            [.90, .96, 1.], opacity * flash * .95, true);
          // Delicate upward silver mist bead bouncing slightly off the curved silk.
          const hop = Math.sin(impactAge / 24 * Math.PI);
          rainBatch.star(contactPt.x + edge * impactAge * .18, contactPt.y - hop * 5.5 * scale,
            .65 * scale, [.84, .94, 1.], opacity * flash * .65);
        }

        // Tip condensation pearl & delicate mist glint as runoff detaches off the umbrella edge.
        const spill = Math.max(0, y - slideEnd);
        if (diversion > .9 && opacity > .04 && spill > 0 && spill < 16) {
          dripping++;
          const tipFlash = 1 - spill / 16;
          rainBatch.star(prev.x, prev.y, 1.05 * scale, [.92, .97, 1.], opacity * tipFlash * .95);
          rainBatch.star(prev.x + edge * spill * .20, prev.y - spill * .26, .62 * scale,
            [.82, .93, 1.], opacity * tipFlash * .78);
        }
      } else {
        // Free-falling silky continuous star-rain needle (single smooth tapered streak, zero beaded dots).
        const tail = samplePoint(y - streakLen);
        const head = samplePoint(y);
        rainBatch.segment(tail.x, tail.y, head.x, head.y, halfW, color, opacity * .74, 3);
      }
    }

    // Last lingering drop detaching from the right umbrella tip during 7 -> 8 draining.
    const lastDrop = easedRange(draining, .39, .58) * (1 - easedRange(draining, .83, 1));
    if (lastDrop > .006) {
      const fall = Math.max(0, (draining - .44) / .56);
      const dropX = rightTip.x + fall * shape.radius * .14;
      const dropY = rightTip.y + fall ** 2 * shape.radius * .80;
      const prevFall = Math.max(0, fall - .08);
      const tailX = rightTip.x + prevFall * shape.radius * .14;
      const tailY = rightTip.y + prevFall ** 2 * shape.radius * .80;
      rainBatch.segment(tailX, tailY, dropX, dropY, 2.2 * scale, [.78, .91, 1.], lastDrop * .78, 3);
      rainBatch.star(dropX, dropY, 1.35 * scale, [.88, .96, 1.], lastDrop * .92, true);
      dripping++;
    }

    rainBatch.end(viewport);
    return { diverted, dripping };
  }

  return {
    view, rainView,
    update(sun: ReturnType<typeof solarLayout>, q: number, time: number, viewport: Viewport, draining = 0, closing = 0) {
      const rain = easedRange(q, .02, .37) * (1 - draining);
      const canopyLight = easedRange(q, .10, .31) * (1 - easedRange(closing, .58, 1));
      const shape = umbrellaShape(sun, q, viewport.mobile, closing, time);
      const reach = 1.14 * easedRange(q, .02, .35);
      const runoff = updateRain(shape, rain, reach, time, viewport, draining);
      updateCanopy(shape, canopyLight, rain, time, viewport);
      return {
        ...runoff, open: shape.open, canopyLight, rain,
        handleLift: shape.lift, leftOpen: shape.leftOpen, rightOpen: shape.rightOpen, rimFlex: shape.flex,
        tipHeightDifference: crown(shape, 1).y - crown(shape, -1).y,
        handleBottom: shape.y + shape.stem * shape.cosTilt + shape.hook * (1 + shape.sinTilt),
      };
    },
  };
}
