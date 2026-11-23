import { Container } from 'pixi.js';
import type { Scene, SceneFrame } from '../../engine/contracts.ts';
import { createGalaxyBackdrop } from '../../visuals/galaxy/backdrop.ts';
import { createSolarLight, sampleEclipse, solarLayout } from '../../visuals/solar/eclipse.ts';
import { createUmbrella } from './umbrella.ts';

const SOLO_ECLIPSE_END = .46;

export function createScene(): Scene {
  const view = new Container({ eventMode: 'none' });
  const sky = createGalaxyBackdrop(false, 'field');
  view.addChild(sky.view);
  let frame: SceneFrame | undefined;
  let glow: ReturnType<typeof createSolarLight>;
  let umbrella: ReturnType<typeof createUmbrella>;
  let diagnostics: Record<string, unknown> = {};
  return {
    view,
    async prepare(context, signal) {
      await sky.prepare(context, signal);
      signal.throwIfAborted();
      glow = createSolarLight(context);
      umbrella = createUmbrella(context.seed);
      view.addChild(glow.view, umbrella.rainView, umbrella.view);
    },
    resize(viewport) { sky.resize(viewport); },
    sample(next) { frame = next; },
    render() {
      if (!frame) return;
      const { viewport, ambientTime, reducedMotion, scrollDriven, q, reveal } = frame;
      const time = reducedMotion ? 0 : ambientTime;
      let eclipse = scrollDriven ? reveal ?? 1 : Math.min(1, q / SOLO_ECLIPSE_END);
      let shelter = scrollDriven ? q : Math.max(0, (q - SOLO_ECLIPSE_END) / (1 - SOLO_ECLIPSE_END));
      if (reducedMotion) {
        eclipse = eclipse < .2 ? 0 : eclipse < .72 ? .39 : 1;
        shelter = scrollDriven ? Number(shelter >= .48) : 1;
      }
      sky.sample({ ...frame, scrollDriven: true, q: 1 });
      sky.render();
      const layout = solarLayout(viewport);
      const pose = sampleEclipse(eclipse);
      glow.update(layout, pose, time);
      diagnostics = { ...pose, eclipse, ...umbrella.update(layout, shelter, time, viewport), sun: layout };
    },
    reset(reason) { sky.reset(reason); },
    dispose() { sky.dispose(); view.destroy({ children: true }); frame = undefined; },
    diagnostics() { return diagnostics; },
  };
}
