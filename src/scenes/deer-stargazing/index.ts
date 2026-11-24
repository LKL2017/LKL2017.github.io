import { Container } from 'pixi.js';
import type { Scene, SceneFrame, Viewport } from '../../engine/contracts.ts';
import { easedRange } from '../../visuals/solar/eclipse.ts';
import { createFawn } from './fawn.ts';
import { createMeadow, meadowY } from './meadow.ts';
import { createNightSky } from './night-sky.ts';

export function createScene(): Scene {
  const view = new Container({ eventMode: 'none' });
  const sky = createNightSky();
  const ground = new Container({ eventMode: 'none' });
  const meadow = createMeadow();
  const fawn = createFawn();
  let seed: number;
  let frame: SceneFrame | undefined;
  let diagnostics: Record<string, unknown> = {};
  ground.addChild(meadow.backdrop, fawn.view, meadow.foreground);
  view.addChild(sky.view, ground);

  function resize(viewport: Viewport) {
    sky.resize(viewport, seed);
    meadow.resize(viewport, seed);
    const { width, height, mobile } = viewport;
    const hoofX = mobile ? .33 : .35;
    const size = Math.min(height * .159 / 105, width * .33 / 99);
    fawn.view.position.set(width * hoofX, meadowY(hoofX, viewport) + 1);
    fawn.view.scale.set(size);
  }

  return {
    view,
    async prepare(context) {
      seed = context.seed;
      resize(context.viewport);
    },
    resize,
    sample(next) { frame = next; },
    reset() { frame = undefined; },
    render() {
      if (!frame) return;
      const { q, reveal, reducedMotion, scrollDriven } = frame;
      const time = reducedMotion ? 0 : frame.ambientTime;
      const arrival = reducedMotion || !scrollDriven ? 1
        : reveal === undefined ? .84 + .16 * easedRange(q, 0, .30) : reveal * .84;
      const stars = easedRange(arrival, 0, .46);
      const land = easedRange(arrival, .46, .82);
      const silhouette = easedRange(arrival, .66, .94);
      const look = easedRange(arrival, .77, 1);

      sky.sample(stars, time);
      ground.visible = land > 0;
      ground.alpha = land;
      if (ground.visible) {
        fawn.view.alpha = silhouette;
        fawn.update(look, time);
        meadow.sample(time);
      }
      diagnostics = { stars, land, silhouette, look };
    },
    dispose() {
      view.destroy({ children: true });
      meadow.dispose();
      frame = undefined;
    },
    diagnostics() { return diagnostics; },
  };
}
