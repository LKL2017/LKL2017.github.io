import { Container } from 'pixi.js';
import type { Scene, SceneFrame, Viewport } from '../../engine/contracts.ts';
import { easedRange } from '../../visuals/solar/eclipse.ts';
import { createFawn } from './fawn.ts';
import { createMeadow, meadowY } from './meadow.ts';
import { createNightSky } from './night-sky.ts';

export function createScene(): Scene {
  const view = new Container({ eventMode: 'none' });
  const ground = new Container({ eventMode: 'none' });
  const fawn = createFawn();
  let sky: ReturnType<typeof createNightSky>;
  let meadow: ReturnType<typeof createMeadow>;
  let seed: number;
  let frame: SceneFrame | undefined;
  let diagnostics: Record<string, unknown> = {};

  function resize(viewport: Viewport) {
    if (!sky || !meadow) return;
    sky.resize(viewport, seed);
    const { width, height, mobile } = viewport;
    const hoofX = mobile ? .34 : .35;
    const size = Math.min(height * .17 / 114, width * .37 / 111);
    const groundY = meadowY(hoofX, viewport);
    meadow.resize(viewport, seed, hoofX);
    fawn.setFooting((x) => (meadowY(hoofX + x * size / width, viewport) - groundY) / size);
    fawn.view.position.set(width * hoofX, groundY);
    fawn.view.scale.set(size);
  }

  return {
    view,
    async prepare(context) {
      seed = context.seed;
      sky = createNightSky(context);
      meadow = createMeadow(context);
      ground.addChild(meadow.farRidge, meadow.fireflies, fawn.view, meadow.foreground, meadow.grass);
      view.addChild(sky.backdrop, meadow.horizon, sky.view, ground);
      resize(context.viewport);
    },
    resize,
    sample(next) { frame = next; },
    reset() { frame = undefined; },
    render() {
      if (!frame || !sky || !meadow) return;
      const { q, reveal, reducedMotion, scrollDriven } = frame;
      const time = reducedMotion ? 0 : Math.max(0, frame.ambientTime - (frame.activationTime ?? 0));
      const storyArrival = reveal === undefined ? .84 + .16 * Math.min(1, Math.max(0, q / .62)) : reveal * .84;
      const soloArrival = .84 * easedRange(q, 0, .64) + .16 * Math.min(1, Math.max(0, (q - .64) / .36));
      const arrival = reducedMotion ? 1 : scrollDriven ? storyArrival : soloArrival;
      const stars = easedRange(arrival, 0, .46);
      // Let the night emerge behind the retreating water before the grass appears.
      const atmosphere = reveal !== undefined && !reducedMotion
        ? easedRange(reveal, .07, .78)
        : easedRange(arrival, .20, .76);
      const horizon = easedRange(arrival, .43, .73);
      const land = easedRange(arrival, .52, .82);
      const silhouette = easedRange(arrival, .65, .89);
      // Single-eased, unhurried head lift across the full entry into the stargazing checkpoint.
      const look = reducedMotion ? 1
        : reveal !== undefined ? 0
        : scrollDriven ? easedRange(q, 0, .62) : easedRange(q, .64, 1);

      // A quiet glance and ear turn lead into the brief meteor, leaving room between passes.
      const cycle = time % 14;
      const settled = reducedMotion || reveal !== undefined ? 0 : easedRange(silhouette, .84, 1);
      const glance = easedRange(cycle, 5.12, 6.05) * (1 - easedRange(cycle, 6.35, 7.55)) * settled;
      const gaze = look + (.15 - .43 * look) * glance;
      const earTurn = easedRange(cycle, 4.92, 5.32) * (1 - easedRange(cycle, 5.43, 6.12)) * settled;
      const meteorStart = 6.48;
      const meteorEnd = 7.45;
      const meteor = easedRange(cycle, meteorStart, 6.70) * (1 - easedRange(cycle, 6.9, meteorEnd)) * settled * look;

      sky.sample(stars, atmosphere, look, time,
        { progress: (cycle - meteorStart) / (meteorEnd - meteorStart), opacity: meteor }, reveal === undefined || !!reducedMotion);
      meadow.horizon.visible = horizon > 0;
      meadow.horizon.alpha = horizon;
      ground.visible = land > 0;
      ground.alpha = land;
      if (ground.visible) {
        fawn.update(gaze, time, silhouette, earTurn);
        meadow.sample(time, land * easedRange(arrival, .60, .84));
      }
      diagnostics = { stars, horizon, land, silhouette, look, gaze, meteor };
    },
    dispose() {
      view.destroy({ children: true });
      meadow?.dispose();
      fawn.dispose();
      sky?.dispose();
      frame = undefined;
    },
    diagnostics() { return diagnostics; },
  };
}
