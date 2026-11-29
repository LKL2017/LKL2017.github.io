import { Container } from 'pixi.js';
import type { Scene, SceneFrame } from '../../engine/contracts.ts';
import { createGalaxyBackdrop } from '../../visuals/galaxy/backdrop.ts';
import { seededRandom } from '../../visuals/galaxy/galaxy.ts';
import { easedRange, solarLayout } from '../../visuals/solar/eclipse.ts';
import { createMoravianStar, formedMoravianStar } from '../../visuals/solar/moravian-star.ts';
import { createGuideStar, guideStarLayout, guideStarOpacity } from '../../visuals/stars/guide-star.ts';
import { createUmbrella } from '../../visuals/solar/umbrella.ts';
import { createAnimalStars } from './animal-stars.ts';
import { createFishSchool, schools } from './fish.ts';
import { createWater } from './water.ts';
import { createWhale } from './whale.ts';

export function createScene(): Scene {
  const view = new Container({ eventMode: 'none' });
  const sky = createGalaxyBackdrop(false, 'field');
  let guideStar: ReturnType<typeof createGuideStar>;
  let umbrella: ReturnType<typeof createUmbrella>;
  let water: ReturnType<typeof createWater>;
  let whale: ReturnType<typeof createWhale>;
  let star: ReturnType<typeof createMoravianStar>;
  let motes: ReturnType<typeof createAnimalStars>;
  let fish: ReturnType<typeof createFishSchool>[] = [];
  let dust: { x: number; y: number; rate: number; r: number; phase: number; bokeh: boolean }[] = [];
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
      guideStar = createGuideStar(context);
      umbrella = createUmbrella(context);
      motes = createAnimalStars(context, 128, [.48, .82, .98]);
      fish = schools.map((school, index) => createFishSchool(school, context, index));
      const random = seededRandom(context.seed);
      dust = Array.from({ length: 128 }, (_, i) => {
        const bokeh = i >= 114;
        return {
          x: random(), y: random(),
          rate: bokeh ? .008 + random() * .011 : .010 + random() * .021,
          r: bokeh ? 2.1 + random() * 2.4 : .42 + random() ** 3 * 1.45,
          phase: random() * Math.PI * 2,
          bokeh,
        };
      });
      view.addChild(water.view, fish[0]!.view, whale.view, fish[1]!.view, fish[2]!.view, motes.view,
        star.view, guideStar.view, umbrella.rainView, umbrella.view);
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
      const retreat = easedRange(exit, .16, .85);
      const animalExit = Math.min(1, exit / .8);
      const starVisibility = 1 - easedRange(exit, .67, .90);
      const layout = solarLayout(viewport);

      const destination = guideStarLayout(viewport);
      const lift = easedRange(exit, .14, .92);
      const drift = easedRange(exit, .24, .92);
      const collapse = easedRange(exit, .38, .88);
      const roundOff = easedRange(exit, .46, .84);
      const starLayout = {
        x: layout.x + (destination.x - layout.x) * drift,
        y: layout.y + (destination.y - layout.y) * lift,
        radius: layout.radius * (1 - .91 * collapse),
      };

      sky.view.visible = waterAmount < 1;
      if (sky.view.visible) {
        sky.sample({ ...frame, ambientTime: time, scrollDriven: true, q: 1, departure: undefined });
        sky.render();
      }
      const underwaterStarGlow = waterAmount * starVisibility * (1 - easedRange(exit, .36, .84));
      water.update(viewport, waterAmount, depth, retreat, time, starLayout.x, starLayout.y, underwaterStarGlow);
      const whalePose = whale.update(viewport, time, animals, animalExit, quality);
      fish.forEach(school => school.update(viewport, quality, time, animals, animalExit));

      const moteAlpha = waterAmount * (1 - easedRange(exit, .24, .94));
      motes.begin();
      if (moteAlpha > .002) {
        const count = (viewport.mobile || quality === 'economy') ? 68 : dust.length;
        const glowReach = Math.min(viewport.width, viewport.height) * .28;
        for (let i = 0; i < count; i++) {
          const mote = dust[i]!;
          const driftY = mote.y - time * mote.rate;
          const y = driftY - Math.floor(driftY);
          const edge = easedRange(y, 0, .13) * (1 - easedRange(y, .91, 1));
          const x = mote.x + .018 * Math.sin(mote.phase + time * .38);
          const px = x * viewport.width;
          const py = y * viewport.height;
          const inWater = easedRange(y, retreat * 1.2 - .1, retreat * 1.2 + .1);
          const nearStar = Math.exp(-(((px - starLayout.x) ** 2 + (py - starLayout.y) ** 2) / (glowReach * glowReach)));
          const baseLight = mote.bokeh
            ? .09 + .05 * Math.sin(mote.phase + time * .45)
            : .26 + .16 * Math.sin(mote.phase + time * .62);
          const alpha = moteAlpha * edge * inWater * (baseLight + nearStar * (mote.bokeh ? .10 : .38) * underwaterStarGlow);
          if (alpha > .004) motes.dot(px, py, mote.r * (viewport.mobile ? .88 : 1), alpha);
        }
      }
      motes.end(viewport, time);

      const starPose = {
        ...formedMoravianStar,
        longTips: 1 - roundOff, shortTips: 1 - easedRange(exit, .40, .79),
        flashStrength: 1 - collapse,
      };
      const { top } = star.update(starLayout, starPose, time, reducedMotion, starVisibility);
      const guideVisibility = easedRange(exit, .62, .90);
      guideStar.update(
        starLayout.x,
        starLayout.y,
        destination.scale * (1 + .55 * (1 - collapse)),
        guideVisibility * guideStarOpacity(0, time),
      );
      const shelter = umbrella.update(layout, 1, time, viewport, draining, closing);
      diagnostics = { water: waterAmount, depth, retreat, whale: whalePose, animals, draining, closing,
        ...shelter, star: { ...starLayout, time, top }, starVisibility, guideVisibility };
    },
    reset(reason) { sky.reset(reason); },
    dispose() {
      sky.dispose();
      view.destroy({ children: true });
      guideStar?.dispose();
      frame = undefined;
    },
    diagnostics() { return diagnostics; },
  };
}
