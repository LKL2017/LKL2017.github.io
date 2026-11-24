import { Container, Graphics } from 'pixi.js';
import type { Scene, SceneFrame } from '../../engine/contracts.ts';
import { createGalaxyBackdrop } from '../../visuals/galaxy/backdrop.ts';
import { seededRandom } from '../../visuals/galaxy/galaxy.ts';
import { easedRange, solarLayout } from '../../visuals/solar/eclipse.ts';
import { createMoravianStar, formedMoravianStar } from '../../visuals/solar/moravian-star.ts';
import { createUmbrella } from '../../visuals/solar/umbrella.ts';
import { createFishSchool, schools } from './fish.ts';
import { createWater } from './water.ts';
import { createWhale } from './whale.ts';

export function createScene(): Scene {
  const view = new Container({ eventMode: 'none' });
  const sky = createGalaxyBackdrop(false, 'field');
  const motes = new Graphics({ eventMode: 'none' });
  const umbrella = createUmbrella();
  let water: ReturnType<typeof createWater>;
  let whale: ReturnType<typeof createWhale>;
  let star: ReturnType<typeof createMoravianStar>;
  let fish: ReturnType<typeof createFishSchool>[] = [];
  let dust: { x: number; y: number; rate: number; r: number; phase: number }[] = [];
  let frame: SceneFrame | undefined;
  let diagnostics: Record<string, unknown> = {};
  view.addChild(sky.view);

  return {
    view,
    async prepare(context, signal) {
      await sky.prepare(context, signal);
      signal.throwIfAborted();
      water = createWater(context);
      whale = createWhale(context);
      star = createMoravianStar(context);
      fish = schools.map((school, index) => createFishSchool(school, context, index));
      const random = seededRandom(context.seed);
      dust = Array.from({ length: 110 }, () => ({
        x: random(), y: random(), rate: .010 + random() * .021,
        r: .35 + random() ** 3 * 1.60, phase: random() * Math.PI * 2,
      }));
      view.addChild(water.view, fish[0]!.view, whale.view, fish[1]!.view, fish[2]!.view, motes,
        star.view, umbrella.rainView, umbrella.view);
    },
    resize(viewport) { sky.resize(viewport); },
    sample(next) { frame = next; },
    render() {
      if (!frame) return;
      const { q, viewport, reducedMotion, quality, reveal, departure } = frame;
      const time = reducedMotion ? 0 : frame.ambientTime;
      const entry = reducedMotion
        ? (reveal ?? 1) < .35 ? 0 : (reveal ?? 1) < .72 ? .52 : 1
        : reveal ?? 1;
      const exit = reducedMotion ? 0 : departure ?? 0;
      const draining = easedRange(entry, 0, .24);
      const closing = easedRange(entry, .24, .52);
      const waterAmount = easedRange(entry, .52, .92);
      const animals = easedRange(entry, .64, 1);
      const depth = .25 + .64 * easedRange(reducedMotion ? .42 : q, .05, .93);
      const retreat = easedRange(exit, .10, .94);
      const starRetreat = easedRange(exit, .13, .87);
      const starVisibility = 1 - starRetreat;
      const layout = solarLayout(viewport);

      sky.view.visible = waterAmount < 1;
      if (sky.view.visible) {
        sky.sample({ ...frame, ambientTime: time, scrollDriven: true, q: 1, departure: undefined });
        sky.render();
      }
      water.update(viewport, waterAmount, depth, retreat, time);
      const whalePose = whale.update(viewport, time, animals, exit, quality);
      fish.forEach(school => school.update(viewport, quality, time, animals, exit));

      const moteAlpha = waterAmount * (1 - easedRange(exit, .24, .94));
      motes.visible = moteAlpha > 0;
      if (motes.visible) {
        motes.clear();
        const count = (viewport.mobile || quality === 'economy') ? 55 : dust.length;
        for (let i = 0; i < count; i++) {
          const mote = dust[i]!;
          const drift = mote.y - time * mote.rate;
          const y = drift - Math.floor(drift);
          const edge = easedRange(y, 0, .13) * (1 - easedRange(y, .91, 1));
          const x = mote.x + .018 * Math.sin(mote.phase + time * .38);
          const light = .24 + .15 * Math.sin(mote.phase + time * .62);
          const inWater = easedRange(y, retreat * 1.2 - .1, retreat * 1.2 + .1);
          const alpha = moteAlpha * edge * light * inWater;
          if (alpha > .005) motes.circle(x * viewport.width, y * viewport.height, mote.r).fill({ color: 0x8fc4e2, alpha });
        }
      }
      const starLayout = { ...layout, y: layout.y + viewport.height * .047 * starRetreat,
        radius: layout.radius * (1 - .22 * starRetreat) };
      const { top } = star.update(starLayout, formedMoravianStar, time, reducedMotion, starVisibility);
      const shelter = umbrella.update(layout, 1, time, viewport, draining, closing);
      diagnostics = { water: waterAmount, depth, retreat, whale: whalePose, animals, draining, closing,
        ...shelter, star: { ...starLayout, time, top }, starVisibility };
    },
    reset(reason) { sky.reset(reason); },
    dispose() {
      sky.dispose();
      view.destroy({ children: true });
      frame = undefined;
    },
    diagnostics() { return diagnostics; },
  };
}
