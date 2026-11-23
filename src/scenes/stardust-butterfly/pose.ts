import type { ButterflyActor } from './stream.ts';
import { butterflySize, clamp01, smooth } from './motion.ts';
import type { GalaxyProjection } from '../../visuals/galaxy/sampling.ts';
import { seededRandom } from '../../visuals/galaxy/galaxy.ts';

export interface WingPoint { x: number; y: number; side: number; hind: boolean; rim: boolean; size: number; alpha: number }
export interface FlightPose { flap: number; pitch: number; bank: number; heading: number; size: number; morph: number; time: number; phase: number; flex: number }
type XY = readonly [number, number];
const fore: readonly (readonly XY[])[] = [
  [[.035,-.16],[.25,-.79],[1.14,-1.12],[.94,-.58]],
  [[.94,-.58],[.99,-.22],[.52,.06],[.035,.08]],
];
const hind: readonly (readonly XY[])[] = [
  [[.035,.06],[.71,-.05],[.84,.62],[.43,.66]],
  [[.43,.66],[.17,.63],[.10,.34],[.035,.17]],
];
export function wingBoundary(isHind: boolean, value: number): XY {
  const q = clamp01(value), path = (isHind ? hind : fore)[q < .5 ? 0 : 1]!;
  const t = q < .5 ? q * 2 : (q - .5) * 2, a = 1 - t;
  return [a*a*a*path[0]![0]+3*a*a*t*path[1]![0]+3*a*t*t*path[2]![0]+t*t*t*path[3]![0],
    a*a*a*path[0]![1]+3*a*a*t*path[1]![1]+3*a*t*t*path[2]![1]+t*t*t*path[3]![1]];
}
export function wingDust(seed: number): WingPoint[] {
  const random = seededRandom(seed);
  const points: WingPoint[] = [];
  for (const side of [-1, 1]) for (const isHind of [true, false]) {
    for (let i = 0; i < 34; i++) {
      const rim = i < 17;
      const edge = wingBoundary(isHind, rim ? i / 16 : random());
      const r = rim ? 1 : Math.sqrt(random()) * .82;
      points.push({ x: side * (.035 + (edge[0] - .035) * r), y: edge[1] * r, side, hind: isHind, rim,
        size: rim ? .35 + random() * .28 : .28 + random() * .22, alpha: rim ? .48 + random() * .3 : .20 + random() * .32 });
    }
  }
  return points;
}
export function flightPose(actor: ButterflyActor, time: number, morph: number, projection: GalaxyProjection, mobile: boolean, reduced = false, scrollDriven = false): FlightPose {
  const individual = actor.star.phase;
  const phase = time * (4.2 + actor.star.rank * 2.5) * Math.PI * 2 + individual;
  const emergence = smooth((morph - .48) / .46);
  const phaseIn = scrollDriven ? smooth((morph - .98) / .02) : smooth((morph - .88) / .12);
  // A first deliberate opening meets the autonomous flap smoothly at b=1.
  const clap = .30 + .87 * Math.cos(phase) + .11 * Math.sin(phase * 2);
  const flap = reduced ? .16 : (1 - phaseIn) * (1.43 - emergence * 1.32) + phaseIn * clap;
  const pitch = reduced ? .08 : .11 + Math.sin(phase - .6) * .075 * (scrollDriven ? phaseIn : 1) + actor.flightPitch;
  const bank = reduced ? 0 : actor.bank;
  return { flap, pitch, bank, heading: actor.heading, size: butterflySize(actor.star, actor.radius, projection, mobile),
    morph, time, phase, flex: reduced ? 0 : scrollDriven ? phaseIn : 1 };
}

/** Wing hinge + spanwise bend, then body pitch/bank/yaw, then the same fixed
 * inclined camera as the galaxy. Points at the wing root stay attached. */
export function projectWing(x: number, y: number, side: number, isHind: boolean, pose: FlightPose, projection: GalaxyProjection) {
  const growth = smooth((pose.morph - .25) / .65);
  const span = Math.abs(x), root = side * .035;
  const lag = (isHind ? .08 : 0) + span * span * .11;
  const theta = pose.flap + Math.sin(pose.phase - lag) * lag * pose.flex;
  let px = root + (x - root) * Math.cos(theta) * growth;
  let py = y * growth;
  let pz = Math.abs(x - root) * Math.sin(theta) * growth;
  // Flexible tips form a shallow cup, rather than rotating a rigid flat card.
  pz += span * span * Math.sin(pose.phase - .35) * .10 * growth * pose.flex;
  const rolledX = px * Math.cos(pose.bank) + pz * Math.sin(pose.bank);
  pz = -px * Math.sin(pose.bank) + pz * Math.cos(pose.bank); px = rolledX;
  const pitchedY = py * Math.cos(pose.pitch) - pz * Math.sin(pose.pitch);
  pz = py * Math.sin(pose.pitch) + pz * Math.cos(pose.pitch); py = pitchedY;
  const c = Math.cos(pose.heading), s = Math.sin(pose.heading);
  const wx = s * px - c * py, wy = -c * px - s * py;
  return { x: wx * pose.size, y: (wy * projection.axisRatio - pz * Math.sqrt(1 - projection.axisRatio ** 2)) * pose.size, z: pz * pose.size };
}
