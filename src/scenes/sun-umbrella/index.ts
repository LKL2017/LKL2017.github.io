import { Container } from 'pixi.js';
import type { Scene, SceneFrame } from '../../engine/contracts.ts';
import { clamp } from '../../story/timeline.ts';
import { createGalaxyBackdrop } from '../../visuals/galaxy/backdrop.ts';
import { createSolarLight, sampleEclipse, solarLayout } from '../../visuals/solar/eclipse.ts';
import { createSolarNetwork } from './solar-network.ts';
import { createMoravianStar, sampleMoravianStar } from '../../visuals/solar/moravian-star.ts';
import { createUmbrella } from '../../visuals/solar/umbrella.ts';
import { TOTAL_ECLIPSE } from '../../visuals/solar/story-poses.ts';

const SOLO_ECLIPSE_END = .33;
const SHELTER_START = .63;
const SHELTER_END = .95;

export function createScene(): Scene {
  const view = new Container({ eventMode: 'none' });
  const sky = createGalaxyBackdrop(false, 'field');
  view.addChild(sky.view);
  let frame: SceneFrame | undefined;
  let glow: ReturnType<typeof createSolarLight>;
  let network: ReturnType<typeof createSolarNetwork>;
  let moravian: ReturnType<typeof createMoravianStar>;
  let umbrella: ReturnType<typeof createUmbrella>;
  let diagnostics: Record<string, unknown> = {};
  return {
    view,
    async prepare(context, signal) {
      await sky.prepare(context, signal);
      signal.throwIfAborted();
      glow = createSolarLight(context, 3.12);
      network = createSolarNetwork(context);
      moravian = createMoravianStar(context);
      umbrella = createUmbrella(context);
      view.addChild(glow.view, network.view, moravian.view, umbrella.rainView, umbrella.view);
    },
    resize(viewport) { sky.resize(viewport); },
    sample(next) { frame = next; },
    render() {
      if (!frame) return;
      const { viewport, ambientTime, reducedMotion, scrollDriven, q, reveal } = frame;
      const time = reducedMotion ? 0 : ambientTime;
      let eclipse = scrollDriven ? reveal ?? 1 : Math.min(1, q / SOLO_ECLIPSE_END);
      let chapter = scrollDriven ? q : clamp((q - SOLO_ECLIPSE_END) / (1 - SOLO_ECLIPSE_END));
      if (reducedMotion) {
        eclipse = eclipse < .2 ? 0 : eclipse < .72 ? .39 : 1;
        chapter = !scrollDriven || chapter >= .76 ? 1 : chapter >= .31 ? .60 : 0;
      }
      sky.sample({ ...frame, ambientTime: time, scrollDriven: true, q: 1 });
      sky.render();
      const layout = solarLayout(viewport);
      const pose = sampleEclipse(eclipse);
      // Carry the same reveal across the boundary between the eclipse and the first rain.
      const presentation = reducedMotion ? Number(eclipse === 1)
        : Math.min(1, (Math.max(0, eclipse - .90) + chapter) / .26);
      const star = sampleMoravianStar(chapter);
      const shelter = clamp((chapter - SHELTER_START) / (SHELTER_END - SHELTER_START));
      const shrinkingSun = { ...layout, radius: layout.radius * (1 - .38 * star.body) };
      glow.update(shrinkingSun, pose, time, presentation, star.solarLight, star.cooling);
      network.update(shrinkingSun, pose.uncover, time, presentation, 1 - star.body, star.cooling);
      const { top: starTop, flare } = moravian.update(layout, star, time, reducedMotion);
      diagnostics = { ...pose, eclipse, presentation, star, starTop, flare, ...umbrella.update(layout, shelter, time, viewport), sun: layout };
    },
    reset(reason) { sky.reset(reason); },
    dispose() { sky.dispose(); view.destroy({ children: true }); frame = undefined; },
    diagnostics() { return diagnostics; },
  };
}

function createSolarPoseScene(reveal: number): Scene {
  const solar = createScene();
  return {
    ...solar,
    sample(frame) { solar.sample({ ...frame, q: 0, reveal: frame.reveal ?? reveal, scrollDriven: true }); },
  };
}

export function createTotalityScene(): Scene { return createSolarPoseScene(TOTAL_ECLIPSE); }
export function createSunScene(): Scene { return createSolarPoseScene(1); }
