import { FillGradient, Graphics } from 'pixi.js';
import type { Viewport } from '../../engine/contracts.ts';
import { seededRandom } from '../../visuals/galaxy/galaxy.ts';

export function meadowY(x: number, { mobile, height }: Viewport) {
  const crest = Math.exp(-(((x - .32) / .35) ** 2));
  return height * ((mobile ? .888 : .923) - .042 * crest + .003 * Math.sin(x * 9));
}

export function createMeadow() {
  const horizon = new Graphics();
  const farRidge = new Graphics();
  const foreground = new Graphics();
  const grass = new Graphics();
  const nightGlow = new FillGradient({
    type: 'radial', center: { x: .5, y: .5 }, outerCenter: { x: .5, y: .5 },
    innerRadius: 0, outerRadius: .5, textureSize: 128,
    colorStops: [
      { offset: 0, color: '#3b526987' },
      { offset: .36, color: '#31486264' },
      { offset: .74, color: '#283c541c' },
      { offset: 1, color: '#283c5400' },
    ],
  });
  const distantShade = new FillGradient({
    end: { x: 1, y: 0 },
    colorStops: [
      { offset: 0, color: '#0a111b00' },
      { offset: .22, color: '#0b152084' },
      { offset: .57, color: '#0a111b42' },
      { offset: .82, color: '#0b121d64' },
      { offset: 1, color: '#080f1800' },
    ],
  });
  let blades: { x: number; y: number; length: number; lean: number; phase: number }[] = [];
  let lastGrassTime = NaN;

  function blade(target: Graphics, x: number, y: number, length: number, lean: number, width: number) {
    target.moveTo(x - width, y)
      .quadraticCurveTo(x + lean * .16, y - length * .58, x + lean, y - length)
      .quadraticCurveTo(x + lean * .60, y - length * .48, x + width, y).closePath();
  }

  return {
    horizon, farRidge, foreground, grass,
    resize(viewport: Viewport, seed: number, hoofX: number) {
      const { width, height, mobile } = viewport;
      const glowWidth = width * (mobile ? 1.9 : 1.45);
      horizon.clear().rect(width * .44 - glowWidth / 2, height * (mobile ? .48 : .53),
        glowWidth, height * (mobile ? .67 : .63)).fill(nightGlow);
      const ridge = mobile ? .79 : .823;
      farRidge.clear().moveTo(0, height * (ridge + .035))
        .bezierCurveTo(width * .11, height * (ridge + .025), width * .15, height * (ridge - .014), width * .32, height * ridge)
        .bezierCurveTo(width * .50, height * (ridge + .008), width * .59, height * (ridge + .064), width * .72, height * (ridge + .055))
        .bezierCurveTo(width * .85, height * (ridge + .046), width * .94, height * (ridge + (mobile ? .035 : .013)),
          width, height * (ridge + (mobile ? .040 : .017)))
        .lineTo(width, height).lineTo(0, height).closePath().fill(distantShade);

      foreground.clear().moveTo(0, meadowY(0, viewport));
      for (let i = 1; i <= 96; i++) {
        const x = i / 96;
        foreground.lineTo(width * x, meadowY(x, viewport));
      }
      foreground.lineTo(width, height).lineTo(0, height).closePath().fill(0x080e14);

      const random = seededRandom(seed);
      blades = [];
      lastGrassTime = NaN;
      // Leave most of the hillside open, with a few grasses along the ridge and at the frame edge.
      for (const [center, spread, count, depth] of [
        [hoofX - .045, .08, 9, .007], [hoofX + .026, .05, 7, .006],
        [.71, .13, mobile ? 4 : 7, .020], [.95, .16, 9, .064], [.07, .14, 7, .078],
      ] as const) {
        for (let i = 0; i < count; i++) {
          const x = center + (random() - .5) * spread;
          const y = meadowY(x, viewport) + height * (depth + random() * .009);
          const length = height * (.004 + random() ** 2 * .010 + depth * .22);
          const lean = (random() - .33) * length;
          blade(foreground, width * x, y, length, lean, .45 + depth * 7);
          foreground.fill(depth > .05 ? 0x0a1219 : 0x111d27);
          if (i % 4 === 0) blades.push({ x: width * x, y, length: length * .85, lean, phase: random() * Math.PI * 2 });
        }
      }
    },
    sample(time: number) {
      if (time === lastGrassTime) return;
      lastGrassTime = time;
      grass.clear();
      for (const { x, y, length, lean, phase } of blades) {
        const sway = Math.sin(time * .64 + phase) * length * .15;
        blade(grass, x + 1, y, length, lean + sway, .55);
        grass.fill(0x101a24);
      }
    },
    dispose() {
      nightGlow.destroy();
      distantShade.destroy();
    },
  };
}
