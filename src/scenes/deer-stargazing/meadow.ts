import { Container, FillGradient, Graphics } from 'pixi.js';
import type { Viewport } from '../../engine/contracts.ts';
import { seededRandom } from '../../visuals/galaxy/galaxy.ts';

export function meadowY(x: number, { mobile, height }: Viewport) {
  const crest = Math.exp(-(((x - .32) / .27) ** 2));
  const rise = Math.exp(-(((x - 1.11) / .32) ** 2));
  return height * ((mobile ? .893 : .923) - .046 * crest - .066 * rise + .004 * Math.sin(x * 17 + .5));
}

export function createMeadow() {
  const haze = new Graphics();
  const slopes = new Graphics();
  const tufts = new Graphics();
  const wind = new Graphics();
  const backdrop = new Container({ eventMode: 'none' });
  const foreground = new Container({ eventMode: 'none' });
  backdrop.addChild(haze, slopes);
  foreground.addChild(tufts, wind);
  const gradient = new FillGradient({
    start: { x: 0, y: 0 }, end: { x: 0, y: 1 },
    colorStops: [
      { offset: 0, color: '#00000000' },
      { offset: .74, color: '#132a4282' },
      { offset: 1, color: '#233d58d9' },
    ],
  });
  let moving: { x: number; y: number; length: number; lean: number; phase: number }[] = [];

  function grassBlade(target: Graphics, x: number, y: number, length: number, lean: number, width: number) {
    target.moveTo(x - width, y)
      .quadraticCurveTo(x + lean * .15, y - length * .59, x + lean, y - length)
      .quadraticCurveTo(x + lean * .58, y - length * .49, x + width, y).closePath();
  }

  return {
    backdrop, foreground,
    resize(viewport: Viewport, seed: number) {
      const { width, height, mobile } = viewport;
      const lift = mobile ? .031 : 0;
      haze.clear().rect(0, height * .36, width, height * .64).fill(gradient);
      slopes.clear().moveTo(0, height * (.825 - lift))
        .bezierCurveTo(width * .18, height * (.780 - lift), width * .27, height * (.788 - lift), width * .43, height * (.838 - lift))
        .bezierCurveTo(width * .68, height * (.914 - lift), width * .83, height * (.747 - lift), width, height * (.795 - lift))
        .lineTo(width, height).lineTo(0, height).closePath().fill(0x162a3a)
        .moveTo(0, height * (.891 - lift))
        .bezierCurveTo(width * .17, height * (.915 - lift), width * .44, height * (.882 - lift), width * .54, height * (.865 - lift))
        .bezierCurveTo(width * .69, height * (.838 - lift), width * .83, height * (.822 - lift), width, height * (.871 - lift))
        .lineTo(width, height).lineTo(0, height).closePath().fill(0x102229)
        .moveTo(0, meadowY(0, viewport));
      for (let i = 1; i <= 96; i++) {
        const x = i / 96;
        slopes.lineTo(width * x, meadowY(x, viewport));
      }
      slopes.lineTo(width, height).lineTo(0, height).closePath().fill(0x071419);

      const random = seededRandom(seed);
      moving = [];
      tufts.clear();
      const count = mobile ? 43 : 79;
      for (let i = 0; i < count; i++) {
        const x = (i + random()) / count;
        const y = meadowY(x, viewport) + height * (.003 + random() ** 2 * .074);
        const size = height * (.006 + random() ** 2 * .022);
        const lean = (random() - .42) * size;
        const blades = 2 + Math.floor(random() * 4);
        for (let j = 0; j < blades; j++) {
          const length = size * (.36 + random() * .64);
          const spread = (j - (blades - 1) / 2) * 1.65;
          grassBlade(tufts, x * width + spread, y, length, lean + spread * 2.3, .45 + random() * .85);
          tufts.fill(i % 4 === 0 ? 0x193139 : i % 3 === 0 ? 0x10262a : 0x0b1d20);
        }
        if (i % 4 === 0) {
          moving.push({ x: x * width, y, length: size * 1.18, lean, phase: random() * 6.28 });
        }
      }
    },
    sample(time: number) {
      wind.clear();
      for (const blade of moving) {
        const sway = Math.sin(time * .94 + blade.phase) * blade.length * .19;
        grassBlade(wind, blade.x, blade.y, blade.length, blade.lean + sway, .83);
        wind.fill(0x162e35);
      }
    },
    dispose() { gradient.destroy(); },
  };
}
