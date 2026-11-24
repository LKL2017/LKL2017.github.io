import type { Quality, SceneContext, Viewport } from '../../engine/contracts.ts';
import { seededRandom } from '../../visuals/galaxy/galaxy.ts';
import { easedRange } from '../../visuals/solar/eclipse.ts';
import { createAnimalStars } from './animal-stars.ts';

type Curve = readonly [number, number, number, number, number, number, number, number];
type Part = 'body' | 'nearFin' | 'farFin' | 'fluke';
interface WhaleStar { x: number; y: number; part: Part; radius: number; light: number; phase: number }

function whaleStars(seed: number) {
  const random = seededRandom(seed);
  const stars: WhaleStar[] = [];
  function point(x: number, y: number, part: Part, light: number, size = 1) {
    stars.push({
      x, y, part, light: light * (.65 + random() * .35),
      radius: size * (.50 + random() ** 2 * .82), phase: random() * Math.PI * 2,
    });
  }

  function curve(points: Curve, count: number, light: number, part: Part = 'body') {
    const [x0, y0, x1, y1, x2, y2, x3, y3] = points;
    for (let i = 0; i < count; i++) {
      const t = (i + random() * .56) / count;
      const a = (1 - t) ** 3;
      const b = 3 * (1 - t) ** 2 * t;
      const c = 3 * (1 - t) * t ** 2;
      const d = t ** 3;
      point(a * x0 + b * x1 + c * x2 + d * x3 + (random() - .5) * .004,
        a * y0 + b * y1 + c * y2 + d * y3 + (random() - .5) * .0035, part, light);
    }
  }

  // Rostrum, rising back, small dorsal fin, and a narrow tail stock.
  curve([-.49, .013, -.485, -.025, -.399, -.082, -.31, -.094], 42, .93);
  curve([-.31, -.094, -.195, -.120, -.091, -.098, .012, -.066], 43, .88);
  curve([.012, -.066, .059, -.051, .070, -.075, .089, -.087], 15, .75);
  curve([.089, -.087, .105, -.089, .094, -.052, .115, -.045], 11, .74);
  curve([.115, -.045, .215, -.012, .280, -.010, .362, -.020], 35, .81);
  curve([.362, .020, .278, .017, .210, .046, .106, .067], 35, .63);
  curve([.106, .067, -.083, .131, -.250, .127, -.418, .066], 55, .68);
  curve([-.418, .066, -.459, .050, -.497, .043, -.49, .013], 19, .84);
  curve([-.478, .022, -.440, .015, -.400, .030, -.351, .039], 20, .61);
  for (let i = 0; i < 6; i++) {
    const start = -.415 + i * .013;
    curve([start, .043 + i * .004, start + .055, .073, start + .115, .092, start + .190, .100],
      21, .34 - i * .026);
  }

  // Long curved flippers, with the far one submerged in darker water.
  for (const part of ['farFin', 'nearFin'] as const) {
    const far = part === 'farFin';
    const tipX = far ? -.017 : .044;
    const tipY = far ? -.194 : .239;
    const light = far ? .27 : .79;
    curve([-.197, .047, -.164, .064, -.023, tipY * .73, tipX, tipY], 31, light, part);
    curve([tipX, tipY, tipX + .033, tipY * 1.03, -.034, .088, -.134, .039], 29, light * .86, part);
    curve([-.166, .055, -.131, .051, -.015, tipY * .78, tipX + .011, tipY * .94], 23, light * .47, part);
  }

  // Both fluke tips fold back toward a small notch, like a shallow crescent.
  curve([.349, -.019, .391, -.035, .437, -.116, .535, -.108], 29, .87, 'fluke');
  curve([.535, -.108, .513, -.086, .506, -.029, .461, -.002], 25, .78, 'fluke');
  curve([.461, -.002, .499, .018, .501, .082, .526, .105], 21, .72, 'fluke');
  curve([.526, .105, .446, .103, .412, .050, .349, .019], 29, .82, 'fluke');
  curve([.362, .000, .432, -.017, .461, -.055, .506, -.094], 18, .37, 'fluke');
  curve([.362, .000, .432, .015, .471, .046, .504, .082], 18, .33, 'fluke');

  for (let i = 0; i < 650; i++) {
    const x = -.470 + random() * .819;
    const broad = Math.max(0, 1 - ((x + .217) / .36) ** 2);
    const y = .014 + (random() * 2 - 1) * (.014 + .092 * broad);
    point(x, y, 'body', .13 + .22 * random() ** 2, .91);
  }
  point(-.379, .016, 'body', .99, 1.9);
  return stars;
}

export function createWhale(context: SceneContext) {
  const stars = whaleStars(context.seed ^ 0x4131);
  const dots = createAnimalStars(context, stars.length, [.22, .74, .92]);

  return {
    view: dots.view,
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

      dots.begin();
      if (visibility > .001 && x > -size * .57 && x < width + size * .56) {
        for (const [index, point] of stars.entries()) {
          if (quality === 'economy' && index % 3 === 2 && point.light < .35) continue;
          let dx = point.x;
          let dy = point.y;
          // The traveling bend strengthens rearward through the tail stock.
          const tail = easedRange(dx, -.14, .36);
          const tailWave = .067 * tail * Math.sin(stroke - tail * 1.05);
          dy += tailWave;
          dx -= tail * .012 * (1 - Math.cos(stroke - tail * .8));
          if (point.part === 'fluke') {
            dy = point.y * (.79 + .21 * Math.cos(stroke - .8)) + .067 * fluke;
            dx += point.y * (.27 * fluke + bank);
          } else if (point.part !== 'body') {
            const fin = point.part === 'nearFin' ? finBend : -finBend;
            const reach = dy - .04;
            dx += reach * (.19 * fin + bank * .54);
            dy = .04 + reach * (.90 + .10 * fin + bank * (point.part === 'nearFin' ? .21 : -.21));
          } else {
            dy *= 1 + bank * .24;
          }
          const sparkle = .84 + .16 * Math.sin(point.phase + time * 1.8);
          const radius = point.radius * (mobile ? .92 : 1.24);
          dots.dot(x + (dx * cosPitch - dy * sinPitch) * size,
            y + (dx * sinPitch + dy * cosPitch) * size,
            radius, visibility * point.light * sparkle);
        }
      }
      dots.end(viewport, time);
      return { x, y, visibility, fluke, pitch };
    },
  };
}
