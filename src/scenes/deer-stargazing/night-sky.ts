import { Container, FillGradient, Graphics } from 'pixi.js';
import type { Viewport } from '../../engine/contracts.ts';
import { seededRandom } from '../../visuals/galaxy/galaxy.ts';
import { easedRange } from '../../visuals/solar/eclipse.ts';

export function createNightSky() {
  const view = new Container({ eventMode: 'none' });
  const backdrop = new Graphics();
  const groups = Array.from({ length: 9 }, () => new Graphics());
  const guideStar = new Graphics();
  const meteor = new Graphics();
  const skyGradient = new FillGradient({
    end: { x: 0, y: 1 },
    colorStops: [
      { offset: 0, color: '#080d1a' },
      { offset: .38, color: '#101b2f' },
      { offset: .68, color: '#17283e' },
      { offset: .87, color: '#26394d' },
      { offset: 1, color: '#26394d' },
    ],
  });
  const halo = new FillGradient({
    type: 'radial', center: { x: .5, y: .5 }, outerCenter: { x: .5, y: .5 },
    innerRadius: 0, outerRadius: .5, textureSize: 64,
    colorStops: [
      { offset: 0, color: '#c8deffbd' },
      { offset: .18, color: '#a9caff66' },
      { offset: .48, color: '#8eb5ed20' },
      { offset: 1, color: '#739fdb00' },
    ],
  });
  view.addChild(...groups, guideStar, meteor);
  let meteorStartX = 0;
  let meteorStartY = 0;
  let meteorTravelX = 0;
  let meteorTravelY = 0;

  return {
    view, backdrop,
    resize({ width, height, mobile }: Viewport, seed: number) {
      backdrop.clear().rect(0, 0, width, height).fill(skyGradient);
      const random = seededRandom(seed);
      const starX = mobile ? .76 : .70;
      const starY = mobile ? .33 : .25;
      for (const group of groups) group.clear();
      const count = mobile ? 260 : 490;
      for (let i = 0; i < count; i++) {
        const x = random();
        const scatter = (random() + random() + random() - 1.5) * .27;
        const y = i % 4 === 0 ? .10 + .29 * x + scatter : random() * .81;
        const radius = .36 + random() ** 4 * .84;
        const color = random() > .80 ? 0xe2dcca : random() > .45 ? 0xd0e0f4 : 0x8caad7;
        const light = .27 + random() ** 2 * .56;
        const sightlineX = starX - (y - starY) * (mobile ? .69 : .63);
        const openness = .58 + .42 * easedRange(Math.abs(x - sightlineX), .035, .22);
        const altitude = 1 - .68 * easedRange(y, .55, .83);
        groups[i % groups.length]!.circle(x * width, y * height, radius)
          .fill({ color, alpha: light * altitude * openness });
      }

      const size = mobile ? .85 : 1;
      guideStar.position.set(starX * width, starY * height);
      guideStar.scale.set(size);
      guideStar.clear().rect(-12, -12, 24, 24).fill(halo)
        .poly([0, -7, .6, -.8, 5, 0, .6, .8, 0, 7, -.6, .8, -5, 0, -.6, -.8]).fill(0x789bc5)
        .circle(0, 0, 1.45).fill(0xe5eeff);

      meteorStartX = width * (mobile ? .79 : .81);
      meteorStartY = height * (mobile ? .34 : .29);
      meteorTravelX = -width * (mobile ? .28 : .17);
      meteorTravelY = height * (mobile ? .05 : .075);
      const tail = Math.min(width, height) * (mobile ? .095 : .078);
      meteor.rotation = Math.atan2(meteorTravelY, meteorTravelX);
      meteor.clear()
        .poly([-tail, 0, -tail * .15, 1.45, 0, .64, 0, -.64, -tail * .15, -1.45]).fill({ color: 0x9bbef7, alpha: .14 })
        .poly([-tail * .62, 0, 0, .57, 0, -.57]).fill({ color: 0xacccff, alpha: .61 })
        .circle(0, 0, 1.0).fill(0xd9eaff);
    },
    sample(reveal: number, atmosphere: number, look: number, time: number, streak: { progress: number; opacity: number }) {
      backdrop.visible = atmosphere > 0;
      backdrop.alpha = atmosphere;
      view.visible = reveal > 0;
      if (!view.visible) return;
      for (const [index, group] of groups.entries()) {
        const offset = index * .060;
        const appeared = easedRange(reveal, offset, offset + .48);
        const wave = Math.sin(index * 2.39 + time * (.76 + index * .12));
        group.alpha = appeared * (.80 + .20 * wave);
      }
      guideStar.alpha = easedRange(reveal, .16, .77) * (.72 + .22 * look + .06 * Math.sin(time * .90));
      meteor.visible = streak.opacity > 0;
      if (meteor.visible) {
        meteor.position.set(meteorStartX + meteorTravelX * streak.progress, meteorStartY + meteorTravelY * streak.progress);
        meteor.alpha = .84 * streak.opacity;
      }
    },
    dispose() {
      skyGradient.destroy();
      halo.destroy();
    },
  };
}
