import { Container, Graphics } from 'pixi.js';
import type { Scene, SceneFrame } from '../../engine/contracts.ts';
import { createGalaxyBackdrop } from '../../visuals/galaxy/backdrop.ts';
import { seededRandom } from '../../visuals/galaxy/galaxy.ts';
import { fract } from '../../visuals/galaxy/sampling.ts';
import { createSolarLight, easedRange, solarLayout, type EclipsePose } from '../../visuals/solar/eclipse.ts';

interface InfallStar {
  phase: number;
  scatter: number;
  brightness: number;
  width: number;
  lane: number;
  rate: number;
}

function streamPoint(p: number, point: InfallStar, radius: number, span: number) {
  const distance = radius * 1.015 + span * (1 - p ** 1.65);
  const angle = -2.73 + point.lane * .33 + p ** 1.48 * (2.95 - point.lane * .28) + point.scatter;
  const axisRatio = .60 + .40 * easedRange(p, .40, .87);
  return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance * axisRatio };
}

export function createScene(): Scene {
  const view = new Container({ eventMode: 'none' });
  const sky = createGalaxyBackdrop(false, 'center');
  const shadow = new Graphics({ eventMode: 'none' });
  const dust = new Graphics({ eventMode: 'none', blendMode: 'add' });
  view.addChild(sky.view, shadow, dust);
  let frame: SceneFrame | undefined;
  let glow: ReturnType<typeof createSolarLight>;
  let particles: InfallStar[] = [];
  let diagnostics: Record<string, unknown> = {};
  return {
    view,
    async prepare(context, signal) {
      await sky.prepare(context, signal);
      signal.throwIfAborted();
      const random = seededRandom(context.seed);
      particles = Array.from({ length: 290 }, (_, i) => ({
        phase: random(), scatter: (random() - .5) * .060,
        brightness: .27 + random() * .70, width: .52 + random() * 1.07,
        lane: i % 3, rate: .38 + random() * .14,
      }));
      glow = createSolarLight(context);
      view.addChild(glow.view);
    },
    resize(viewport) { sky.resize(viewport); },
    sample(next) { frame = next; },
    render() {
      if (!frame) return;
      const { viewport, reducedMotion, ambientTime } = frame;
      const q = reducedMotion ? (frame.q < .16 ? 0 : frame.q < .68 ? .47 : frame.q < .87 ? .78 : 1) : frame.q;
      const contraction = easedRange(q, .01, .23);
      const dimming = easedRange(q, .09, .48);
      const vanish = easedRange(q, .57, .74);
      const ember = easedRange(q, .85, 1);
      const time = reducedMotion ? 0 : ambientTime;
      sky.setCore(1 - dimming, 1 - .66 * contraction, 1 - easedRange(q, .01, .58));
      sky.sample({ ...frame, scrollDriven: true, q: 1 });
      sky.render();
      const { centerX: x, centerY: y } = sky.state().projection;
      const short = Math.min(viewport.width, viewport.height);
      const r = short * (.013 + .045 * contraction);
      shadow.clear();
      dust.clear();
      if (contraction > .0001 && vanish < 1) {
        shadow.circle(x, y, r).fill({ color: 0x000000, alpha: contraction * (1 - vanish) });
        const arc = easedRange(q, .025, .23) * (1 - vanish);
        for (let i = 0; i < 76; i++) {
          const f = i / 75;
          const a = 1.16 + f * 3.38 + q * .42;
          const pulse = .72 + .28 * Math.cos(f * 12 - time * 2.5);
          const strength = Math.sin(f * Math.PI) ** 1.3 * arc * pulse;
          const edge = r * (1 + .024 * Math.sin(i * 2.5));
          const px = x + edge * Math.cos(a);
          const py = y + edge * Math.sin(a);
          dust.circle(px, py, .48 + .54 * strength).fill({ color: 0xffbf79, alpha: strength * (.61 + .22 * Math.sin(i * 14.7)) });
        }
        const intake = easedRange(q, .11, .29) * (1 - easedRange(q, .49, .68));
        const travel = easedRange(q, .18, .69);
        const remaining = 1 - .59 * easedRange(q, .42, .69);
        const count = viewport.mobile ? 216 : particles.length;
        for (let i = 0; i < count && intake > .001; i++) {
          const point = particles[i]!;
          const p = fract(point.phase + travel * (.64 + point.lane * .10) + time * point.rate);
          const packet = .39 + .61 * (.5 + .5 * Math.cos(p * 13 - time * 2.2 + point.lane * 2.1)) ** 2;
          const alpha = point.brightness * intake * packet * easedRange(p, 0, .11)
            * (1 - easedRange(p, .88, .995)) * (1 + .55 * easedRange(p, .59, .90));
          if (alpha < .02) continue;
          const span = short * (.177 - point.lane * .024) * remaining;
          const head = streamPoint(p, point, r, span);
          const color = point.lane === 2 ? 0xb7bbff : 0xffc28d;
          dust.circle(x + head.x, y + head.y, point.width * (1 - .28 * p)).fill({ color, alpha: Math.min(1, alpha) });
          if (p > .32 && i % 4 === 0) {
            const tail = streamPoint(p - (.013 + .017 * p), point, r, span);
            dust.moveTo(x + tail.x, y + tail.y).lineTo(x + head.x, y + head.y)
              .stroke({ color, alpha: alpha * .43, width: point.width * .77, cap: 'round' });
          }
        }
      }
      const afterglow: EclipsePose = { ember, diamond: 0, corona: 0, uncover: 0 };
      glow.update(solarLayout(viewport), afterglow, time);
      diagnostics = { contraction, dimming, vanish, ember };
    },
    reset(reason) { sky.reset(reason); },
    dispose() { sky.dispose(); view.destroy({ children: true }); frame = undefined; },
    diagnostics() { return diagnostics; },
  };
}
