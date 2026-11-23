import { Graphics } from 'pixi.js';
import type { Viewport } from '../../engine/contracts.ts';
import { seededRandom } from '../../visuals/galaxy/galaxy.ts';
import { easedRange, type solarLayout } from '../../visuals/solar/eclipse.ts';

const seedsBlue = [0xa6c8ff, 0xc2d5ff, 0xe6efff, 0x98abf6] as const;
const ribEnds = [-1, -.66, -.33, 0, .33, .66, 1] as const;

function umbrellaShape(sun: ReturnType<typeof solarLayout>, open: number) {
  const span = sun.radius * 1.46;
  return {
    x: sun.x - sun.radius * .09,
    y: sun.y - sun.radius * (2.67 + open * .08),
    half: span * (.16 + .84 * open),
    depth: span * (.74 - .16 * open),
    stem: sun.radius * 1.14,
    handle: Math.max(8, sun.radius * .228),
  };
}
type Umbrella = ReturnType<typeof umbrellaShape>;

function canopyY(umbrella: Umbrella, u: number) {
  return umbrella.y + umbrella.depth * (1 - Math.sqrt(Math.max(0, 1 - u * u)));
}

function hemY(umbrella: Umbrella, u: number) {
  return umbrella.y + umbrella.depth * (.88 + .12 * u * u - .18 * Math.abs(Math.sin((1 + u) * Math.PI * 3)));
}

function star(view: Graphics, x: number, y: number, radius: number, color: number, alpha: number) {
  if (alpha > .006) view.circle(x, y, radius).fill({ color, alpha });
}

interface Drop {
  lane: number;
  rate: number;
  phase: number;
  opacity: number;
  size: number;
  hue: number;
}

/** q positions the canopy. The same seeded rain can sample any timestamp with no history. */
export function createUmbrella(seed: number) {
  const view = new Graphics({ eventMode: 'none', blendMode: 'add' });
  const rainView = new Graphics({ eventMode: 'none', blendMode: 'add' });
  const random = seededRandom(seed);
  const drops: Drop[] = Array.from({ length: 116 }, () => ({
    lane: random() * 2 - 1, rate: .40 + random() * .32, phase: random(),
    opacity: .33 + random() * .62, size: .64 + random() * .65, hue: random(),
  }));
  const lights = Array.from({ length: 156 }, () => ({
    size: .54 + random() * .67, shine: .44 + random() * .55,
    color: seedsBlue[Math.floor(random() * seedsBlue.length)]!,
  }));

  function drawCanopy(umbrella: Umbrella, light: number, mobile: boolean) {
    const { x, y, half, stem, handle } = umbrella;
    view.clear();
    if (light < .006) return;
    const outline = mobile ? 36 : 64;
    for (let i = 0; i <= outline; i++) {
      const u = i / outline * 2 - 1;
      const point = lights[i]!;
      star(view, x + u * half, canopyY(umbrella, u), point.size * 1.08, point.color, light * point.shine);
      star(view, x + u * half, hemY(umbrella, u), point.size * .91, point.color, light * point.shine * .83);
    }
    for (const [index, tip] of ribEnds.entries()) {
      const count = mobile ? 7 : 11;
      for (let i = 1; i <= count; i++) {
        const p = i / count;
        const point = lights[65 + (index * 11 + i) % 77]!;
        star(view, x + tip * half * p,
          y + (hemY(umbrella, tip) - y) * p ** 1.26,
          point.size * .72, point.color, light * point.shine * .62);
      }
    }
    for (let i = 0; i <= 15; i++) {
      const p = i / 15;
      star(view, x, y + stem * p, .76, 0xbcccfa, light * .74);
    }
    for (let i = 1; i <= 13; i++) {
      const a = Math.PI * (1 - i / 13);
      star(view, x + handle * (1 + Math.cos(a)), y + handle * Math.sin(a) + stem, .72, 0xd6e3ff, light * .79);
    }
    star(view, x, y, 1.45, 0xf0f3ff, light * .91);
  }

  function drawRain(umbrella: Umbrella, light: number, reach: number, coverage: number, time: number, viewport: Viewport) {
    rainView.clear();
    if (light < .006) return 0;
    const count = viewport.mobile ? 58 : drops.length;
    const spread = Math.min(viewport.width * .47, umbrella.stem * 5.7);
    const slant = .092;
    let diverted = 0;
    for (let i = 0; i < count; i++) {
      const drop = drops[i]!;
      const t = drop.phase + time * drop.rate;
      const p = t - Math.floor(t);
      const opacity = light * drop.opacity * easedRange(p, 0, .045)
        * (1 - easedRange(p, .91, 1)) * (1 - easedRange(p, reach - .14, reach));
      const y = p * (viewport.height + 40) - 20;
      // The lane is specified at the roof. The approach leans gently, then falls almost vertically.
      const lane = drop.lane * spread;
      const u = lane / umbrella.half;
      const cappedU = Math.max(-1, Math.min(1, u));
      const contact = canopyY(umbrella, cappedU);
      const edge = Math.sign(lane) || 1;
      const runoff = Math.max(5, umbrella.half * (.52 - .4 * Math.abs(cappedU)));
      const diversion = easedRange(coverage, .17, .81) * (1 - easedRange(Math.abs(u), .91, 1));
      const splashY = contact + runoff;
      if (diversion > .9) diverted++;
      for (let tail = 3; tail >= 0; tail--) {
        const yy = y - tail * (drop.size * 2.1 + 1.6);
        let px = umbrella.x + lane + Math.min(0, yy - contact) * -slant;
        let py = yy;
        let impact = 1;
        if (diversion > 0 && yy >= contact) {
          const slide = easedRange(yy, contact, splashY);
          const nextU = cappedU + (edge - cappedU) * slide;
          const spill = Math.max(0, yy - splashY);
          const runoffX = umbrella.x + umbrella.half * nextU + edge * Math.min(umbrella.half * .12, spill * .16);
          px += (runoffX - px) * diversion;
          py += (canopyY(umbrella, nextU) + spill - py) * diversion;
          impact += .56 * diversion * (1 - easedRange(spill, 0, 14)) * easedRange(yy, contact, contact + 3);
          if (tail === 0 && spill > 2 && spill < 14) {
            star(rainView, px + edge * spill * .22, py - spill * .27, .55, 0xd2e1ff, opacity * diversion * .76 * (1 - spill / 15));
          }
        }
        star(rainView, px, py, drop.size * (1 - tail * .145),
          drop.hue > .68 ? 0xb9c9fa : 0x9fc6ff, opacity * impact * (1 - tail * .25));
      }
    }
    return diverted;
  }

  return {
    view, rainView,
    update(sun: ReturnType<typeof solarLayout>, q: number, time: number, viewport: Viewport) {
      const light = easedRange(q, .02, .37);
      const open = easedRange(q, .19, .69);
      const canopyLight = easedRange(q, .17, .45);
      const umbrella = umbrellaShape(sun, open);
      const reach = 1.14 * easedRange(q, .02, .35);
      const diverted = drawRain(umbrella, light, reach, canopyLight, time, viewport);
      drawCanopy(umbrella, canopyLight, viewport.mobile);
      return { open, canopyLight, rain: light, diverted, handleBottom: umbrella.y + umbrella.stem + umbrella.handle };
    },
  };
}
