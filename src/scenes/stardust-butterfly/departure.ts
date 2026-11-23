import { armPosition, projectArm, type GalaxyProjection } from '../../visuals/galaxy/sampling.ts';
import { smooth, type ButterflyActor } from './stream.ts';

export function followDeparture(actor: ButterflyActor, travel: number, projection: GalaxyProjection): ButterflyActor {
  if (travel === 0) return actor;
  const phase = actor.phase + travel;
  const at = armPosition(actor.arm, actor.star.lane, phase);
  const next = armPosition(actor.arm, actor.star.lane, phase + .001);
  const source = projectArm(at, projection);
  const heading = Math.atan2(next.y - at.y, next.x - at.x);
  const turn = Math.atan2(Math.sin(heading - actor.heading), Math.cos(heading - actor.heading));
  const settle = smooth(travel / .17);
  return {
    ...actor, phase, radius: at.radius, heading: actor.heading + settle * turn, sourceHeading: heading,
    x: source.x + (actor.x - actor.sourceX) * (1 - settle),
    y: source.y + (actor.y - actor.sourceY) * (1 - settle),
    sourceX: source.x, sourceY: source.y, worldX: at.x, worldY: at.y,
    height: actor.height * (1 - settle), bank: actor.bank * (1 - settle), flightPitch: actor.flightPitch * (1 - settle),
    curvature: 1 / Math.max(.25, at.radius),
  };
}
