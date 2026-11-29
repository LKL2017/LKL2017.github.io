import { Buffer, BufferUsage, Container, Geometry, Mesh, MeshGeometry, Rectangle, Shader, UniformGroup } from 'pixi.js';
import type { SceneContext, Viewport } from '../../engine/contracts.ts';
import { seededRandom } from '../../visuals/galaxy/galaxy.ts';
import { easedRange } from '../../visuals/solar/eclipse.ts';
import { createGuideStar, guideStarLayout, guideStarOpacity } from '../../visuals/stars/guide-star.ts';

const SKY_VERTEX = `#version 300 es
precision highp float;
in vec2 aPosition;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

void main() {
  vUV = aPosition;
  vec3 screen = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.);
  gl_Position = vec4(screen.xy, 0., 1.);
}`;

const SKY_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 finalColor;
uniform float uAlpha;
uniform float uTime;
uniform float uAspect;
uniform vec2 uGuide;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * .1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = smoothstep(0., 1., fract(p));
  return mix(
    mix(hash(i), hash(i + vec2(1., 0.)), f.x),
    mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x),
    f.y
  );
}

float fbm(vec2 p) {
  float v = 0.;
  float a = .5;
  mat2 rot = mat2(.8, .6, -.6, .8);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.04 + vec2(3.7, 1.9);
    a *= .5;
  }
  return v;
}

void main() {
  if (uAlpha < .004) discard;
  vec2 p = vUV;

  // Deep midnight-indigo zenith grading smoothly to a cool silvery-slate horizon twilight.
  vec3 zenith = vec3(.024, .043, .092);
  vec3 midHigh = vec3(.048, .086, .165);
  vec3 midLow = vec3(.078, .138, .232);
  vec3 horizon = vec3(.148, .225, .312);

  vec3 sky = mix(zenith, midHigh, smoothstep(0., .38, p.y));
  sky = mix(sky, midLow, smoothstep(.34, .68, p.y));
  sky = mix(sky, horizon, smoothstep(.62, .89, p.y));

  // Whisper-faint diagonal Milky Way veil echoing Acts 1-2 across the quiet upper sky.
  vec2 centered = vec2((p.x - .48) * uAspect, p.y - .30);
  // Gentle diagonal sweep from upper-left toward mid-right.
  float bandCoord = centered.y * .88 - centered.x * .36;
  float along = centered.x * .88 + centered.y * .36;
  float arch = exp(-pow(bandCoord / .23, 2.)) * (1. - smoothstep(.52, .86, p.y));
  float cloud = fbm(vec2(along * 2.6, bandCoord * 4.2) + vec2(2.1, .8));
  float fineDust = fbm(vec2(along * 6.2 - .012 * uTime, bandCoord * 8.5) + vec2(9.3, 4.1));
  float darkLane = smoothstep(.38, .72, fbm(vec2(along * 3.8, bandCoord * 6.4) + vec2(5.2, 7.7)));
  float veil = arch * smoothstep(.24, .78, cloud * .68 + fineDust * .32) * (1. - .46 * darkLane);

  // Keep the fawn's sightline around the guide star uncluttered while letting distant galaxy breathe.
  vec2 fromGuide = vec2((p.x - uGuide.x) * uAspect, p.y - uGuide.y);
  float guideAir = exp(-dot(fromGuide, fromGuide) * 7.5);

  vec3 galaxyGlow = mix(vec3(.13, .21, .38), vec3(.22, .30, .48), fineDust) * veil * .25;
  sky += galaxyGlow + vec3(.09, .16, .28) * guideAir * .10;

  // Anti-banding micro-dither for velvety dark-blue smoothness.
  float dither = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
  sky = max(vec3(0.), sky + dither);
  finalColor = vec4(sky * uAlpha, uAlpha);
}`;

const STAR_VERTEX = `#version 300 es
precision highp float;
in vec2 aCorner;
in vec4 aPosSize; // x, y, radius, revealOffset
in vec4 aColorPhase; // r, g, b, phase
in vec2 aMeta; // baseAlpha, glintFlag
out vec2 vCorner;
out vec4 vColor;
flat out float vGlint;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform float uReveal;
uniform float uTime;

void main() {
  float appeared = smoothstep(aPosSize.w, aPosSize.w + .45, uReveal);
  float rate = .65 + fract(aColorPhase.w * 1.73) * 1.15;
  float twinkle = .76 + .24 * sin(aColorPhase.w * 6.28318 + uTime * rate);
  float alpha = aMeta.x * appeared * twinkle;
  float span = aPosSize.z * (aMeta.y > .5 ? 6.2 : 3.2);
  vec2 pos = aPosSize.xy + aCorner * span;
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(pos, 1.)).xy, 0., 1.);
  vCorner = aCorner;
  vColor = vec4(aColorPhase.rgb, alpha);
  vGlint = aMeta.y;
}`;

const STAR_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vCorner;
in vec4 vColor;
flat in float vGlint;
out vec4 finalColor;

void main() {
  float r = length(vCorner);
  if (r > 1. || vColor.a < .004) discard;
  if (vGlint > .5) {
    vec2 a = abs(vCorner);
    float spikes = exp(-(a.y * 26. + a.x * 3.8)) + exp(-(a.x * 26. + a.y * 3.8));
    float core = exp(-r * r * 48.) * 1.15 + exp(-r * r * 9.) * .30;
    float edge = 1. - smoothstep(.55, 1., r);
    float energy = (core + spikes * .55 * edge) * vColor.a;
    vec3 col = mix(vColor.rgb, vec3(.97, .99, 1.), clamp(core * .80, 0., 1.));
    finalColor = vec4(col * energy, clamp(energy, 0., 1.));
    return;
  }
  float edge = max(fwidth(r) * .55, .04);
  float core = 1. - smoothstep(.24 - edge, .24 + edge, r);
  float halo = exp(-r * r * 5.8) * .38 * (1. - smoothstep(.72, 1., r));
  float energy = (core * .96 + halo) * vColor.a;
  vec3 col = mix(vColor.rgb, vec3(.97, .99, 1.), core * .58);
  finalColor = vec4(col * energy, clamp(energy, 0., 1.));
}`;

const METEOR_VERTEX = `#version 300 es
precision highp float;
in vec2 aPosition;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

void main() {
  vUV = aPosition;
  vec3 screen = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.);
  gl_Position = vec4(screen.xy, 0., 1.);
}`;

const METEOR_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 finalColor;
uniform float uAlpha;

void main() {
  if (uAlpha < .004) discard;
  // vUV.x in [-1, .16] (tail fades from -1 to 0, blazing rounded head centered at 0).
  float tailMask = smoothstep(-1., -.02, vUV.x) * (1. - smoothstep(-.01, .03, vUV.x));
  float along = clamp(vUV.x + 1., 0., 1.);
  float across = abs(vUV.y);
  float width = mix(.04, .18, pow(along, 1.4));
  float core = exp(-pow(across / width, 2.)) * pow(along, 2.4) * tailMask;
  float glow = exp(-pow(across / (width * 2.9), 2.)) * pow(along, 1.7) * .34 * tailMask;

  // Smooth rounded luminous head centered cleanly at (0, 0) with room to fade before x = +0.16.
  vec2 fromHead = vec2(vUV.x * 10.5, vUV.y * 2.2);
  float headR2 = dot(fromHead, fromHead);
  float head = (exp(-headR2 * 3.8) * 1.35 + exp(-headR2 * .75) * .42) * (1. - smoothstep(.09, .16, vUV.x));

  float energy = (core + glow + head) * uAlpha;
  vec3 tailTint = mix(vec3(.45, .72, 1.), vec3(.78, .92, 1.), along);
  vec3 col = mix(tailTint, vec3(.98, .99, 1.), clamp(head * .85 + core * .55, 0., 1.));
  vec3 mapped = 1. - exp(-col * energy * 1.45);
  finalColor = vec4(mapped, clamp(energy, 0., 1.));
}`;

const MAX_STARS = 560;

export function createNightSky(context: SceneContext) {
  const view = new Container({ eventMode: 'none' });

  // 1. Velvety deep-indigo sky with whisper-faint Milky Way veil.
  const skyGeom = new MeshGeometry({
    positions: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });
  const guideUniform = new Float32Array([.70, .25]);
  const skyUniforms = new UniformGroup({
    uAlpha: { type: 'f32', value: 0 },
    uTime: { type: 'f32', value: 0 },
    uAspect: { type: 'f32', value: 1.6 },
    uGuide: { type: 'vec2<f32>', value: guideUniform },
  });
  const skyShader = Shader.from({ gl: { vertex: SKY_VERTEX, fragment: SKY_FRAGMENT }, resources: { uniforms: skyUniforms } });
  const backdrop = new Mesh({ geometry: skyGeom, shader: skyShader, eventMode: 'none', visible: false });

  // 2. Individually twinkling optical starfield.
  const corners = new Float32Array(MAX_STARS * 8);
  const posSize = new Float32Array(MAX_STARS * 16);
  const colorPhase = new Float32Array(MAX_STARS * 16);
  const meta = new Float32Array(MAX_STARS * 8);
  const indices = new Uint16Array(MAX_STARS * 6);
  for (let i = 0; i < MAX_STARS; i++) {
    corners.set([-1, -1, 1, -1, 1, 1, -1, 1], i * 8);
    const v = i * 4;
    indices.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
  }
  const posBuf = new Buffer({ data: posSize, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
  const colBuf = new Buffer({ data: colorPhase, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
  const metaBuf = new Buffer({ data: meta, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
  const starGeom = new Geometry({
    attributes: {
      aCorner: { buffer: corners, format: 'float32x2' },
      aPosSize: { buffer: posBuf, format: 'float32x4' },
      aColorPhase: { buffer: colBuf, format: 'float32x4' },
      aMeta: { buffer: metaBuf, format: 'float32x2' },
    },
    indexBuffer: indices,
  });
  const starUniforms = new UniformGroup({
    uReveal: { type: 'f32', value: 0 },
    uTime: { type: 'f32', value: 0 },
  });
  const starShader = Shader.from({ gl: { vertex: STAR_VERTEX, fragment: STAR_FRAGMENT }, resources: { uniforms: starUniforms } });
  const starsMesh = new Mesh({ geometry: starGeom, shader: starShader, blendMode: 'add', eventMode: 'none' });

  // 3. Shared optical diffraction guide star.
  const guideStar = createGuideStar(context);

  // 4. Optical blazing meteor streak (leading margin x = +0.16 prevents head clipping).
  const meteorGeom = new MeshGeometry({
    positions: new Float32Array([-1, -1, .16, -1, .16, 1, -1, 1]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });
  const meteorUniforms = new UniformGroup({
    uAlpha: { type: 'f32', value: 0 },
  });
  const meteorShader = Shader.from({ gl: { vertex: METEOR_VERTEX, fragment: METEOR_FRAGMENT }, resources: { uniforms: meteorUniforms } });
  const meteor = new Mesh({ geometry: meteorGeom, shader: meteorShader, blendMode: 'add', eventMode: 'none', visible: false });

  context.own({
    dispose() {
      skyGeom.destroy(true);
      skyShader.destroy();
      starGeom.destroy(true);
      starShader.destroy();
      meteorGeom.destroy(true);
      meteorShader.destroy();
    },
  });

  view.addChild(starsMesh, guideStar.view, meteor);
  let meteorStartX = 0;
  let meteorStartY = 0;
  let meteorTravelX = 0;
  let meteorTravelY = 0;
  let guideX = 0;
  let guideY = 0;
  let guideScale = 1;

  return {
    view, backdrop,
    resize(viewport: Viewport, seed: number) {
      const { width, height, mobile } = viewport;
      backdrop.scale.set(width, height);
      skyUniforms.uniforms.uAspect = width / Math.max(1, height);

      const random = seededRandom(seed);
      const guide = guideStarLayout(viewport);
      guideX = guide.x;
      guideY = guide.y;
      guideScale = guide.scale;
      const starX = guide.x / width;
      const starY = guide.y / height;
      guideUniform[0] = starX;
      guideUniform[1] = starY;

      const count = mobile ? 310 : MAX_STARS;
      let cursor = 0;
      for (let i = 0; i < count; i++) {
        const x = random();
        const scatter = (random() + random() + random() - 1.5) * .25;
        const inBand = i % 3 === 0;
        const y = inBand ? .08 + .32 * x + scatter : random() * .82;
        if (y < 0 || y > .84) continue;
        const sizeRoll = random();
        const isGlint = sizeRoll > .972 && y < .62;
        const radius = isGlint
          ? (mobile ? 1.35 : 1.75) + random() * .45
          : (mobile ? .46 : .52) + sizeRoll ** 3.6 * (mobile ? 1.05 : 1.25);

        const hueRoll = random();
        const color: readonly [number, number, number] = hueRoll > .84
          ? [.96, .89, .76] // subtle warm champagne star
          : hueRoll > .46
            ? [.84, .91, 1.] // crisp moonlight white-blue
            : [.58, .74, .96]; // cool sapphire star

        const light = (isGlint ? .74 : .26 + random() ** 1.9 * .62);
        const sightlineX = starX - (y - starY) * (mobile ? .69 : .63);
        const openness = .55 + .45 * easedRange(Math.abs(x - sightlineX), .035, .21);
        const altitude = 1 - .70 * easedRange(y, .54, .83);
        const alpha = light * altitude * openness;
        const revealOffset = (i % 9) * .058;
        const phase = random();

        const idx = cursor++;
        for (let c = 0; c < 4; c++) {
          posSize.set([x * width, y * height, radius, revealOffset], idx * 16 + c * 4);
          colorPhase.set([color[0], color[1], color[2], phase], idx * 16 + c * 4);
          meta.set([alpha, isGlint ? 1 : 0], idx * 8 + c * 2);
        }
      }
      starGeom.indexCount = cursor * 6;
      posBuf.update(cursor * 16 * Float32Array.BYTES_PER_ELEMENT);
      colBuf.update(cursor * 16 * Float32Array.BYTES_PER_ELEMENT);
      metaBuf.update(cursor * 8 * Float32Array.BYTES_PER_ELEMENT);
      starsMesh.boundsArea = new Rectangle(0, 0, width, height);

      meteorStartX = width * (mobile ? .80 : .82);
      meteorStartY = height * (mobile ? .34 : .29);
      meteorTravelX = -width * (mobile ? .30 : .19);
      meteorTravelY = height * (mobile ? .055 : .08);
      const tail = Math.min(width, height) * (mobile ? .13 : .105);
      meteor.rotation = Math.atan2(meteorTravelY, meteorTravelX);
      meteor.scale.set(tail, mobile ? 3.2 : 3.8);
    },
    sample(reveal: number, atmosphere: number, look: number, time: number, streak: { progress: number; opacity: number }, showGuide: boolean) {
      backdrop.visible = atmosphere > .004;
      if (backdrop.visible) {
        skyUniforms.uniforms.uAlpha = atmosphere;
        skyUniforms.uniforms.uTime = time;
      }
      view.visible = reveal > .004;
      if (!view.visible) return;
      starUniforms.uniforms.uReveal = reveal;
      starUniforms.uniforms.uTime = time;
      guideStar.update(
        guideX,
        guideY,
        guideScale,
        showGuide ? easedRange(reveal, .16, .77) * guideStarOpacity(look, time) : 0,
      );
      meteor.visible = streak.opacity > .004;
      if (meteor.visible) {
        meteor.position.set(meteorStartX + meteorTravelX * streak.progress, meteorStartY + meteorTravelY * streak.progress);
        meteorUniforms.uniforms.uAlpha = .92 * streak.opacity;
      }
    },
    dispose() {
      guideStar.dispose();
    },
  };
}
