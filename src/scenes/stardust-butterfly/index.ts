import { Container } from 'pixi.js';
import type { Scene, SceneContext, SceneFrame, Viewport } from '../../engine/contracts.ts';
import { createGalaxyBackdrop } from '../../visuals/galaxy/backdrop.ts';
import { createButterflyArt } from './art.ts';
import { followDeparture } from './departure.ts';
import { ButterflyStream, smooth, type ButterflyActor } from './stream.ts';

export function createScene(): Scene {
  const view = new Container({ eventMode: 'none' });
  const galaxy = createGalaxyBackdrop(true);
  view.addChild(galaxy.view);
  let art: ReturnType<typeof createButterflyArt>;
  let stream: ButterflyStream | undefined;
  let frame: SceneFrame | undefined;
  let actors: ButterflyActor[] = [];
  let projectionKey = '';
  let disposed = false;
  let seed = 20261120;
  let activationTime: number | undefined;
  return {
    view,
    async prepare(context: SceneContext, signal: AbortSignal) {
      await galaxy.prepare(context, signal);
      signal.throwIfAborted();
      seed = context.seed;
      art = createButterflyArt(context); view.addChild(art.view);
    },
    resize(viewport: Viewport) { galaxy.resize(viewport); },
    sample(next) { frame = next; galaxy.sample(next); },
    render() {
      if (!frame || disposed) return;
      galaxy.render();
      const sky = galaxy.state();
      const key = [sky.projection.width, sky.projection.height, sky.projection.radius, sky.projection.axisRatio].join(':');
      const time = frame.ambientTime, reduced = frame.reducedMotion ?? false;
      const reveal = frame.reveal ?? 1;
      activationTime = frame.activationTime;
      if (!stream || (frame.scrollDriven && key !== projectionKey)) stream = new ButterflyStream(sky.points, sky.projection, seed);
      else if (key !== projectionKey) stream.resize(sky.projection, time);
      projectionKey = key;
      const input = { time, flowAt: sky.flowAt, seed, reveal, mobile: frame.viewport.mobile, reduced };
      actors = frame.scrollDriven ? stream.sampleScroll(input) : activationTime === undefined ? [] : stream.sample({
        ...input, activationTime: reduced ? activationTime - 8 : Math.max(2.9, activationTime), clockKey: sky.clockKey,
      });
      if (frame.departure !== undefined) {
        actors = actors.map(actor => followDeparture(actor, sky.armTravel[actor.arm]!, sky.projection));
      }
      const hidden = art.update(actors, sky, time, frame.viewport.mobile, reduced, frame.scrollDriven);
      galaxy.suppressSources(frame.scrollDriven ? hidden : [...hidden, ...stream.retiredSources(time).map(source => ({ ...source, amount: smooth(reveal) }))]);
    },
    reset(reason) {
      galaxy.reset(reason);
      if (reason === 'reenter') { stream = undefined; projectionKey = ''; }
    },
    diagnostics() {
      const poses = art?.poses() ?? [];
      const viewport = frame?.viewport;
      const visibleInFrame = viewport ? actors.filter(actor => {
        const margin = actor.size * 2;
        const { width, height } = viewport;
        return actor.x > -margin && actor.x < width + margin && actor.y > -margin && actor.y < height + margin;
      }).length : 0;
      return { ...galaxy.diagnostics?.(), activationTime, visibleInFrame,
        armTravel: frame?.departure === undefined ? undefined : galaxy.state()?.armTravel,
        byArm: [actors.filter(a => a.arm === 0).length, actors.filter(a => a.arm === 1).length],
        visibleByArm: [0, 1].map(arm => actors.filter(a => a.arm === arm && a.morph > .28).length),
        actors: actors.map((a, i) => ({ arm: a.arm, slot: a.slot, id: a.id, generation: a.generation,
          x: a.x, y: a.y, sourceX: a.sourceX, sourceY: a.sourceY, phase: a.phase, born: a.born, until: a.until,
          birth: a.birth, waiting: a.waiting, segment: a.segment, ...poses[i] })) };
    },
    dispose() {
      if (disposed) return;
      disposed = true; galaxy.dispose(); art?.view.destroy({ children: true });
      view.destroy(); frame = undefined; actors = []; stream = undefined;
    },
  };
}
