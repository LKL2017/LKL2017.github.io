import { Buffer, BufferUsage, Container, FillGradient, Geometry, Graphics, Mesh, Rectangle, Shader } from 'pixi.js';
import type { SceneContext, Viewport } from '../../engine/contracts.ts';
import { seededRandom } from '../../visuals/galaxy/galaxy.ts';
import { easedRange } from '../../visuals/solar/eclipse.ts';

export function meadowY(x: number, { mobile, height }: Viewport) {
  const crest = Math.exp(-(((x - .32) / .35) ** 2));
  return height * ((mobile ? .888 : .923) - .042 * crest + .003 * Math.sin(x * 9));
}

const FIREFLY_VERTEX = `#version 300 es
precision highp float;
in vec2 aCorner;
in vec4 aPosSize; // x, y, radius, alpha
in vec3 aColor;
out vec2 vCorner;
out vec4 vColor;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

void main() {
  vCorner = aCorner;
  vColor = vec4(aColor, aPosSize.w);
  vec2 pos = aPosSize.xy + aCorner * aPosSize.z * 4.5;
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(pos, 1.)).xy, 0., 1.);
}`;

const FIREFLY_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vCorner;
in vec4 vColor;
out vec4 finalColor;

void main() {
  float r = length(vCorner);
  if (r > 1. || vColor.a < .004) discard;
  float core = exp(-r * r * 26.) * .88;
  float halo = exp(-r * r * 3.8) * .42 * (1. - smoothstep(.55, 1., r));
  float energy = (core + halo) * vColor.a;
  vec3 col = mix(vColor.rgb, vec3(.98, .99, 1.), clamp(core * .72, 0., 1.));
  finalColor = vec4(col * energy, clamp(energy, 0., 1.));
}`;

const FIREFLY_COUNT = 14;

export function createMeadow(context: SceneContext) {
  const horizon = new Graphics({ eventMode: 'none' });
  const farRidge = new Container({ eventMode: 'none' });
  const distantRange = new Graphics({ eventMode: 'none' });
  const midHill = new Graphics({ eventMode: 'none' });
  const valleyMist = new Graphics({ eventMode: 'none' });
  const foreground = new Graphics({ eventMode: 'none' });
  const grass = new Graphics({ eventMode: 'none' });
  farRidge.addChild(distantRange, midHill, valleyMist);

  const nightGlow = new FillGradient({
    type: 'radial', center: { x: .5, y: .5 }, outerCenter: { x: .5, y: .5 },
    innerRadius: 0, outerRadius: .5, textureSize: 128,
    colorStops: [
      { offset: 0, color: '#45617ca0' },
      { offset: .34, color: '#35506d6c' },
      { offset: .72, color: '#283c5422' },
      { offset: 1, color: '#283c5400' },
    ],
  });
  const distantMountainShade = new FillGradient({
    end: { x: 0, y: 1 },
    colorStops: [
      { offset: 0, color: '#1a2c4060' },
      { offset: .55, color: '#12203188' },
      { offset: 1, color: '#0a121c96' },
    ],
  });
  const midHillShade = new FillGradient({
    end: { x: 1, y: 0 },
    colorStops: [
      { offset: 0, color: '#0a121d24' },
      { offset: .24, color: '#0d1927a8' },
      { offset: .56, color: '#0b142170' },
      { offset: .84, color: '#0c16238c' },
      { offset: 1, color: '#08101a28' },
    ],
  });
  const mistGradient = new FillGradient({
    end: { x: 0, y: 1 },
    colorStops: [
      { offset: 0, color: '#39557000' },
      { offset: .45, color: '#4262802e' },
      { offset: .78, color: '#2a435a24' },
      { offset: 1, color: '#101d2b00' },
    ],
  });
  const foregroundShade = new FillGradient({
    end: { x: 0, y: 1 },
    colorStops: [
      { offset: 0, color: '#0b131c' },
      { offset: .26, color: '#070d14' },
      { offset: 1, color: '#04080d' },
    ],
  });

  // Optical drifting nocturnal fireflies / meadow light motes.
  const corners = new Float32Array(FIREFLY_COUNT * 8);
  const posSize = new Float32Array(FIREFLY_COUNT * 16);
  const colors = new Float32Array(FIREFLY_COUNT * 12);
  const indices = new Uint16Array(FIREFLY_COUNT * 6);
  for (let i = 0; i < FIREFLY_COUNT; i++) {
    corners.set([-1, -1, 1, -1, 1, 1, -1, 1], i * 8);
    const v = i * 4;
    indices.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
  }
  const posBuf = new Buffer({ data: posSize, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
  const colBuf = new Buffer({ data: colors, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
  const fireflyGeom = new Geometry({
    attributes: {
      aCorner: { buffer: corners, format: 'float32x2' },
      aPosSize: { buffer: posBuf, format: 'float32x4' },
      aColor: { buffer: colBuf, format: 'float32x3' },
    },
    indexBuffer: indices,
  });
  const fireflyShader = Shader.from({ gl: { vertex: FIREFLY_VERTEX, fragment: FIREFLY_FRAGMENT } });
  context.own({ dispose() { fireflyGeom.destroy(true); fireflyShader.destroy(); } });
  const fireflies = new Mesh({ geometry: fireflyGeom, shader: fireflyShader, blendMode: 'add', eventMode: 'none' });

  let blades: { x: number; nx: number; y: number; length: number; lean: number; width: number; phase: number; lit: boolean }[] = [];
  let motes: { x: number; yOffset: number; radius: number; phase: number; rate: number; drift: number; warm: boolean }[] = [];
  let lastViewport: Viewport | undefined;
  let lastGrassTime = NaN;

  function blade(target: Graphics, x: number, y: number, length: number, lean: number, width: number) {
    target.moveTo(x - width, y)
      .quadraticCurveTo(x + lean * .18, y - length * .58, x + lean, y - length)
      .quadraticCurveTo(x + lean * .62, y - length * .48, x + width, y).closePath();
  }

  return {
    horizon, farRidge, foreground, grass, fireflies,
    resize(viewport: Viewport, seed: number, hoofX: number) {
      lastViewport = viewport;
      const { width, height, mobile } = viewport;
      const glowWidth = width * (mobile ? 1.95 : 1.50);
      horizon.clear().rect(width * .44 - glowWidth / 2, height * (mobile ? .46 : .51),
        glowWidth, height * (mobile ? .68 : .64)).fill(nightGlow);

      // 1. Far misty mountain silhouette.
      const farBase = mobile ? .755 : .785;
      distantRange.clear()
        .moveTo(0, height * (farBase + .04))
        .bezierCurveTo(width * .14, height * (farBase - .01), width * .24, height * (farBase + .025), width * .40, height * (farBase + .018))
        .bezierCurveTo(width * .56, height * (farBase + .012), width * .66, height * (farBase - .024), width * .81, height * (farBase - .006))
        .bezierCurveTo(width * .91, height * (farBase + .008), width * .96, height * (farBase + .018), width, height * (farBase + .012))
        .lineTo(width, height).lineTo(0, height).closePath().fill(distantMountainShade);

      // 2. Mid nocturnal hill.
      const ridge = mobile ? .792 : .822;
      midHill.clear().moveTo(0, height * (ridge + .035))
        .bezierCurveTo(width * .11, height * (ridge + .025), width * .15, height * (ridge - .014), width * .32, height * ridge)
        .bezierCurveTo(width * .50, height * (ridge + .008), width * .59, height * (ridge + .064), width * .72, height * (ridge + .055))
        .bezierCurveTo(width * .85, height * (ridge + .046), width * .94, height * (ridge + (mobile ? .035 : .013)),
          width, height * (ridge + (mobile ? .040 : .017)))
        .lineTo(width, height).lineTo(0, height).closePath().fill(midHillShade);

      // 3. Soft low-lying valley mist separating distant hills from the foreground slope.
      valleyMist.clear()
        .rect(0, height * (ridge - .025), width, height * .16)
        .fill(mistGradient);

      // 4. Foreground grassy hill silhouette with soft twilight crest shading.
      foreground.clear().moveTo(0, meadowY(0, viewport));
      for (let i = 1; i <= 96; i++) {
        const x = i / 96;
        foreground.lineTo(width * x, meadowY(x, viewport));
      }
      foreground.lineTo(width, height).lineTo(0, height).closePath().fill(foregroundShade);

      const random = seededRandom(seed);
      blades = [];
      lastGrassTime = NaN;

      // Static base tufts + graceful swaying blades across the meadow ridge and around the fawn's hooves.
      const clusters: readonly (readonly [number, number, number, number])[] = [
        [hoofX - .052, .10, mobile ? 14 : 20, .006],
        [hoofX + .022, .08, mobile ? 12 : 18, .005],
        [.14, .22, mobile ? 12 : 18, .010],
        [.56, .20, mobile ? 10 : 16, .012],
        [.76, .22, mobile ? 10 : 16, .014],
        [.93, .16, mobile ? 10 : 14, .052],
        [.07, .14, mobile ? 9 : 12, .062],
      ];
      for (const [center, spread, count, depth] of clusters) {
        for (let i = 0; i < count; i++) {
          const nx = Math.max(.005, Math.min(.995, center + (random() - .5) * spread));
          const y = meadowY(nx, viewport) + height * (depth + random() * .009);
          const length = height * (.005 + random() ** 1.8 * .017 + depth * .24);
          const lean = (random() - .32) * length * .95;
          const bladeW = .45 + depth * 6.5 + random() * .35;
          blade(foreground, width * nx, y, length, lean, bladeW);
          foreground.fill(depth > .04 ? 0x091119 : 0x0e1923);
          if (i % 2 === 0) {
            blades.push({
              x: width * nx, nx, y,
              length: length * (.95 + random() * .25),
              lean, width: bladeW * .88,
              phase: random() * Math.PI * 2,
              lit: depth < .02 && random() > .62,
            });
          }
        }
      }

      // Seed sparse nocturnal meadow fireflies / starlight motes hovering softly above the slope.
      motes = Array.from({ length: FIREFLY_COUNT }, (_, i) => ({
        x: .06 + random() * .88,
        yOffset: .015 + random() * .115,
        radius: (mobile ? 1.05 : 1.35) + random() * 1.15,
        phase: random() * Math.PI * 2,
        rate: .36 + random() * .42,
        drift: (random() - .5) * .028,
        warm: i % 3 === 0,
      }));
      fireflies.boundsArea = new Rectangle(0, 0, width, height);
    },
    sample(time: number, visibility = 1) {
      if (!lastViewport) return;
      if (time !== lastGrassTime) {
        lastGrassTime = time;
        grass.clear();
        for (const b of blades) {
          // Traveling nocturnal breeze wave across the meadow ridge.
          const gust = Math.sin(time * .74 - b.nx * 4.8 + b.phase) * .72
            + Math.sin(time * 1.38 - b.nx * 9.0 + b.phase * 1.4) * .28;
          const sway = gust * b.length * .19;
          blade(grass, b.x + .8, b.y, b.length, b.lean + sway, b.width);
          grass.fill(b.lit ? 0x162636 : 0x0f1a25);
          if (b.lit) {
            // Whisper-faint starlight edge kissing the tip of taller grass stalks.
            grass.moveTo(b.x + .8 + (b.lean + sway) * .55, b.y - b.length * .56)
              .lineTo(b.x + .8 + b.lean + sway, b.y - b.length)
              .stroke({ color: 0x6f98be, alpha: .18, width: .65, cap: 'round' });
          }
        }
      }

      fireflies.visible = visibility > .004;
      if (!fireflies.visible) return;
      const { width, height, mobile } = lastViewport;
      const count = mobile ? 9 : FIREFLY_COUNT;
      let cursor = 0;
      for (let i = 0; i < count; i++) {
        const m = motes[i]!;
        const nx = m.x + Math.sin(time * .24 + m.phase) * .022 + m.drift * Math.cos(time * .16 + m.phase);
        const clampedX = Math.max(.02, Math.min(.98, nx));
        const baseY = meadowY(clampedX, lastViewport);
        const floatY = Math.sin(time * .42 + m.phase * 1.7) * height * .014;
        const px = clampedX * width;
        const py = baseY - m.yOffset * height + floatY;
        const pulse = Math.pow(.5 + .5 * Math.sin(time * m.rate + m.phase), 2.2);
        const alpha = visibility * (.06 + .34 * pulse) * easedRange(clampedX, .02, .12) * (1 - easedRange(clampedX, .88, .98));
        const col: readonly [number, number, number] = m.warm
          ? [.96, .84, .56] // soft warm nocturnal firefly glow
          : [.62, .82, 1.]; // cool moonlit meadow dust
        const idx = cursor++;
        for (let c = 0; c < 4; c++) {
          posSize.set([px, py, m.radius * (.85 + .30 * pulse), alpha], idx * 16 + c * 4);
          colors.set([col[0], col[1], col[2]], idx * 12 + c * 3);
        }
      }
      fireflyGeom.indexCount = cursor * 6;
      posBuf.update(cursor * 16 * Float32Array.BYTES_PER_ELEMENT);
      colBuf.update(cursor * 12 * Float32Array.BYTES_PER_ELEMENT);
    },
    dispose() {
      nightGlow.destroy();
      distantMountainShade.destroy();
      midHillShade.destroy();
      mistGradient.destroy();
      foregroundShade.destroy();
    },
  };
}
