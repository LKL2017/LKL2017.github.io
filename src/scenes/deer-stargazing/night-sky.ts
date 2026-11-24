import { Container, Graphics } from 'pixi.js';
import type { Viewport } from '../../engine/contracts.ts';
import { seededRandom } from '../../visuals/galaxy/galaxy.ts';
import { easedRange } from '../../visuals/solar/eclipse.ts';

export function createNightSky() {
  const view = new Container({ eventMode: 'none' });
  const groups = Array.from({ length: 9 }, () => new Graphics());
  view.addChild(...groups);

  return {
    view,
    resize({ width, height, mobile }: Viewport, seed: number) {
      const random = seededRandom(seed);
      for (const group of groups) group.clear();
      const count = mobile ? 340 : 690;
      for (let i = 0; i < count; i++) {
        const x = random();
        const band = i % 4 === 0;
        const scatter = (random() + random() + random() - 1.5) * .23;
        const y = band ? .16 + .40 * x + scatter : random() * .91;
        const radius = .34 + random() ** 3 * 1.13;
        const color = random() > .86 ? 0xeedfc8 : random() > .44 ? 0xdce9ff : 0x9cbdf2;
        const alpha = .20 + random() ** 2 * .62;
        groups[i % groups.length]!.circle(x * width, y * height, radius).fill({ color, alpha });
      }

      // Sparse, brighter stars give the fawn a direction to look towards.
      const landmarks = [[.17, .28], [.43, .15], [.57, .46], [.69, .255], [.82, .37], [.91, .13]];
      for (const [i, [x, y]] of landmarks.entries()) {
        const point = groups[(i * 2 + 2) % groups.length]!;
        const size = (i === 3 ? 1.65 : 1) * (mobile ? .8 : 1);
        const px = x! * width, py = y! * height;
        point.circle(px, py, 5 * size).fill({ color: 0x7daaf7, alpha: .06 })
          .circle(px, py, 2.4 * size).fill({ color: 0xa9cdff, alpha: .23 })
          .ellipse(px, py, 4.0 * size, .43 * size).fill({ color: 0xbbd8ff, alpha: .49 })
          .ellipse(px, py, .46 * size, 5.2 * size).fill({ color: 0xbbd8ff, alpha: .56 })
          .circle(px, py, 1.03 * size).fill(0xe6f3ff);
      }
    },
    sample(reveal: number, time: number) {
      view.visible = reveal > 0;
      if (!view.visible) return;
      for (const [index, group] of groups.entries()) {
        const offset = index * .060;
        const appeared = easedRange(reveal, offset, offset + .48);
        const wave = Math.sin(index * 2.39 + time * (1.04 + index * .16));
        group.alpha = appeared * (.74 + .26 * wave);
      }
    },
  };
}
