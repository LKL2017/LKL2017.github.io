import { Container, FillGradient, Graphics } from 'pixi.js';
import type { Scene, SceneFrame, Viewport } from '../../engine/contracts.ts';
import { createGalaxyBackdrop } from '../../visuals/galaxy/backdrop.ts';
import { seededRandom } from '../../visuals/galaxy/galaxy.ts';
import { easedRange, solarLayout } from '../../visuals/solar/eclipse.ts';
import { createMoravianStar, formedMoravianStar } from '../../visuals/solar/moravian-star.ts';
import { createFawn } from './fawn.ts';

function shoreY(x: number, viewport: Viewport) {
  return (viewport.mobile ? .86 : .89) + .017 * Math.sin(x * 7.6 - 1.9) + .022 * (x - .35);
}

export function createScene(): Scene {
  const view = new Container({ eventMode: 'none' });
  const sky = createGalaxyBackdrop(false, 'field');
  const ground = new Container({ eventMode: 'none' });
  const horizon = new Graphics();
  const hills = new Graphics();
  const nearGrass = new Graphics();
  const skyPoints = new Graphics();
  const fawn = createFawn();
  const gradient = new FillGradient({
    start: { x: 0, y: 0 }, end: { x: 0, y: 1 },
    colorStops: [
      { offset: 0, color: '#00000000' },
      { offset: .70, color: '#19365082' },
      { offset: 1, color: '#162a44b8' },
    ],
  });
  let star: ReturnType<typeof createMoravianStar>;
  let frame: SceneFrame | undefined;
  let diagnostics: Record<string, unknown> = {};
  let pins: { x: number; y: number; r: number; phase: number; glow: number }[] = [];
  let blades: { x: number; height: number; lean: number; phase: number; width: number }[] = [];
  ground.addChild(horizon, hills, fawn.view, nearGrass);
  view.addChild(sky.view, skyPoints, ground);

  function resize(viewport: Viewport) {
    sky.resize(viewport);
    const { width, height } = viewport;
    horizon.clear().rect(0, height * .31, width, height * .69).fill(gradient);
    hills.clear().moveTo(0, height * .84)
      .bezierCurveTo(width * .23, height * .75, width * .32, height * .82, width * .57, height * .84)
      .bezierCurveTo(width * .78, height * .85, width * .88, height * .76, width, height * .80)
      .lineTo(width, height).lineTo(0, height).closePath().fill(0x101f2c)
      .moveTo(0, height * shoreY(0, viewport));
    for (let i = 1; i <= 60; i++) {
      hills.lineTo(width * i / 60, height * shoreY(i / 60, viewport));
    }
    hills.lineTo(width, height).lineTo(0, height).closePath().fill(0x061019);
  }

  return {
    view,
    async prepare(context, signal) {
      await sky.prepare(context, signal);
      signal.throwIfAborted();
      star = createMoravianStar(context);
      view.addChild(star.view);
      const random = seededRandom(context.seed);
      pins = Array.from({ length: 123 }, (_, index) => {
        const x = random();
        return { x, y: index < 37 ? .12 + .29 * x + .11 * (random() - .5) : random() * .79,
          r: .39 + .94 * random() ** 3, phase: random() * 6.28, glow: .17 + .45 * random() ** 2 };
      });
      blades = Array.from({ length: 123 }, () => ({
        x: random(), height: .006 + random() ** 3 * .036, lean: random() - .5,
        phase: random() * 6.28, width: .65 + random() * 1.65,
      }));
      resize(context.viewport);
    },
    resize,
    sample(next) { frame = next; },
    render() {
      if (!frame) return;
      const { q, reveal, viewport, reducedMotion } = frame;
      const time = reducedMotion ? 0 : frame.ambientTime;
      const forward = reducedMotion ? Number(reveal === undefined || reveal > .43)
        : reveal === undefined ? .66 + .34 * easedRange(q, 0, .43) : reveal * .66;
      const rise = easedRange(forward, .04, .86);
      const land = easedRange(forward, .38, .89);
      const silhouette = easedRange(forward, .55, .85);
      const attention = easedRange(forward, .68, .80);
      const look = easedRange(forward, .75, .99);
      const { width, height, mobile } = viewport;

      sky.sample({ ...frame, ambientTime: time, scrollDriven: true, q: 1 });
      sky.render();
      skyPoints.visible = rise > 0;
      if (skyPoints.visible) {
        skyPoints.clear();
        for (const pin of pins.slice(0, mobile ? 75 : pins.length)) {
          const twinkle = .75 + .25 * Math.sin(pin.phase + time * (.39 + pin.glow * .8));
          skyPoints.circle(pin.x * width, pin.y * height, pin.r).fill({ color: 0xb2cef4, alpha: pin.glow * rise * twinkle });
        }
      }

      ground.visible = land > 0;
      ground.alpha = land;
      if (ground.visible) {
        const hoofX = mobile ? .31 : .35;
        const size = Math.min(height * .145 / 120, width * .29 / 115);
        fawn.view.position.set(width * hoofX, shoreY(hoofX, viewport) * height + 1);
        fawn.view.scale.set(size);
        fawn.view.alpha = silhouette;
        fawn.update(look, attention, time);
        nearGrass.clear();
        const limit = mobile || frame.quality === 'economy' ? 83 : blades.length;
        for (let i = 0; i < limit; i++) {
          const blade = blades[i]!;
          const x = blade.x * width;
          const y = height * (shoreY(blade.x, viewport) + .003 + .022 * Math.sin(blade.phase) ** 2);
          const length = blade.height * height;
          const sway = .16 * Math.sin(blade.phase + time * (.60 + blade.width * .08));
          const lean = blade.lean * .7 + sway;
          nearGrass.moveTo(x - blade.width, y)
            .quadraticCurveTo(x + length * lean * .39, y - length * .7, x + length * lean, y - length)
            .quadraticCurveTo(x + length * lean * .7 + blade.width, y - length * .6, x + blade.width, y)
            .closePath().fill(i % 3 === 0 ? 0x101f27 : 0x09171e);
        }
      }

      const origin = solarLayout(viewport);
      const layout = {
        x: origin.x + (width * (mobile ? .70 : .65) - origin.x) * rise,
        y: origin.y + (height * (mobile ? .28 : .23) - origin.y) * rise,
        radius: origin.radius * (1 - .78 * rise),
      };
      star.update(layout, formedMoravianStar, time, reducedMotion);
      diagnostics = { rise, land, silhouette, look, star: { ...layout, time } };
    },
    reset(reason) { sky.reset(reason); },
    dispose() {
      sky.dispose();
      view.destroy({ children: true });
      gradient.destroy();
      frame = undefined;
    },
    diagnostics() { return diagnostics; },
  };
}
