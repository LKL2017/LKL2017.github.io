import type { Quality, SceneContext, Viewport } from '../../engine/contracts.ts';
import { seededRandom } from '../../visuals/galaxy/galaxy.ts';
import { easedRange } from '../../visuals/solar/eclipse.ts';
import { createAnimalStars } from './animal-stars.ts';

export const schools = [
  { x: .21, y: .27, mobileY: .161, rx: .088, ry: .054, count: 26, span: .225, size: 10.5, phase: .55, speed: .43, tint: [.44, .84, .92] },
  { x: .72, y: .64, mobileY: .611, rx: .111, ry: .062, count: 36, span: .285, size: 18, phase: 2.55, speed: -.36, tint: [.26, .84, .95] },
  { x: .31, y: .81, mobileY: .807, rx: .132, ry: .043, count: 24, span: .195, size: 8.5, phase: 4.12, speed: .28, tint: [.30, .62, .88] },
] satisfies { x: number; y: number; mobileY: number; rx: number; ry: number;
  count: number; span: number; size: number; phase: number; speed: number; tint: [number, number, number] }[];

const body = [
  [ .38, -.012, 1.02],
  [ .23, -.093, .68],
  [ .04, -.127, .60],
  [-.15, -.094, .56],
  [-.28, -.033, .49],
  [-.17,  .068, .46],
  [ .04,  .101, .54],
  [ .22,  .061, .60],
  [ .13, -.005, .58],
] as const;
const tail = [
  [-.34, 0, .64],
  [-.48, -.092, .68],
  [-.57, -.167, .64],
  [-.52, 0, .42],
  [-.47, .076, .58],
  [-.57, .139, .56],
] as const;
const wake = [
  [-.72, .26, .48],
  [-.96, .16, .38],
  [-1.24, .09, .28],
] as const;

export function createFishSchool(definition: (typeof schools)[number], context: SceneContext, index: number) {
  const random = seededRandom(context.seed + index);
  const dots = createAnimalStars(context, definition.count * (body.length + tail.length + wake.length), definition.tint);
  const members = Array.from({ length: definition.count }, () => ({
    length: definition.size * (.55 + random() * .67),
    lead: (random() - .5) * 2,
    across: (random() - .5) * 2,
    phase: random() * Math.PI * 2,
    light: .54 + random() * .50,
    flick: 6.1 + random() * 3.6,
  }));

  return {
    view: dots.view,
    update(viewport: Viewport, quality: Quality, time: number, reveal: number, departure: number) {
      const hide = easedRange(departure, .22 + index * .09, .62 + index * .13);
      const visible = reveal * (1 - hide);
      dots.begin();
      if (visible > .001) {
        const { width, height, mobile } = viewport;
        const shortSide = Math.min(width, height);
        const clock = time * definition.speed + definition.phase;
        const radiusX = definition.rx * width * (mobile ? 1.42 : 1);
        const radiusY = definition.ry * height;
        const exit = easedRange(departure, .05 + index * .10, .87);
        const originX = width * (definition.x + exit * (index === 1 ? .34 : -.34));
        const originY = height * ((mobile ? definition.mobileY : definition.y) + exit * .10);
        const span = shortSide * definition.span;
        const count = Math.ceil(members.length * (mobile ? .78 : 1) * (quality === 'economy' ? .72 : 1));
        const depthBoost = index === 1 ? 1.18 : index === 0 ? 1.04 : .86;

        for (let i = 0; i < count; i++) {
          const fish = members[i]!;
          const drift = Math.sin(time * .91 + fish.phase);
          const angle = clock + fish.lead * (.45 + .16 * Math.sin(clock * 2)) + drift * .09;
          const second = 2 * angle - definition.phase;
          const direction = Math.sign(definition.speed);
          const vx = -radiusX * (Math.sin(angle) + .18 * Math.sin(second)) * direction;
          const vy = radiusY * (Math.cos(angle) + .28 * Math.cos(second)) * direction;
          const speed = Math.hypot(vx, vy);
          const dx = vx / speed;
          const dy = vy / speed;
          const spread = Math.sqrt(1 - fish.lead ** 2);
          const cross = fish.across * spread * span * (.20 + .08 * Math.sin(angle)) + drift * span * .053;
          const length = fish.lead * span * .22;
          const x = originX + radiusX * (Math.cos(angle) + .09 * Math.cos(second)) - dy * cross + dx * length;
          const y = originY + radiusY * (Math.sin(angle) + .14 * Math.sin(second)) + dx * cross + dy * length;
          const bank = Math.sin(angle + fish.phase);
          const size = fish.length * (mobile ? .80 : 1.04) * (.88 + .12 * bank);
          const glow = visible * fish.light * depthBoost * (.84 + .16 * Math.sin(angle * 2.0 + fish.phase));
          const beat = time * fish.flick + fish.phase;
          for (const [u, v, light] of body) {
            const bend = (1 - Math.abs(u + .3)) * .022 * Math.sin(beat + u * 3.7);
            const yy = v * (.85 + .15 * bank) + bend;
            dots.dot(x + size * (dx * u - dy * yy), y + size * (dy * u + dx * yy),
              (u > .3 ? .84 : .56) * (mobile ? .95 : 1.02), glow * light);
          }
          for (const [u, v, light] of tail) {
            const lengthwise = u + (-.32 - u) * .28 * (1 - Math.cos(beat));
            const yy = v * (.73 + .27 * Math.cos(beat)) + (-u - .28) * .32 * Math.sin(beat);
            dots.dot(x + size * (dx * lengthwise - dy * yy), y + size * (dy * lengthwise + dx * yy),
              .60 * (mobile ? .95 : 1.02), glow * light);
          }
          // Subtle silky luminous swim-wake trailing behind each fish.
          if (quality !== 'economy') {
            for (const [u, light, radius] of wake) {
              const swish = .08 * Math.sin(beat + u * 2.4);
              dots.dot(x + size * (dx * u - dy * swish), y + size * (dy * u + dx * swish),
                radius * (mobile ? .90 : 1.05), glow * light);
            }
          }
        }
      }
      dots.end(viewport, time);
    },
  };
}
