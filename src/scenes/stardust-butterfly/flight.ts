import type { GalaxyStar } from '../../visuals/galaxy/galaxy.ts';
import { armPosition, projectArm, sampleArmStar, type GalaxyProjection } from '../../visuals/galaxy/sampling.ts';
import { BIRTH_SECONDS, butterflySize, motionRandom, smooth } from './motion.ts';

export interface FlightLife { star: GalaxyStar; arm: number; slot: number; generation: number; born: number }
export interface FlightInput {
  time: number; flowAt: (time: number) => number; seed: number; reveal: number; mobile: boolean; reduced: boolean;
  birthProgress?: number;
}
export interface FlightLocation {
  x: number; y: number; sourceX: number; sourceY: number; worldX: number; worldY: number;
  planeX: number; planeY: number; height: number; radius: number; phase: number;
  sourceHeading: number; age: number; birth: number; morph: number; size: number; segment: number;
}
const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));
const radians = (degrees: number) => degrees * Math.PI / 180;

/** Four random-access control values; uniform per-actor duration makes joins C1. */
function spline(seed: number, coordinate: number, channel: number) {
  const segment = Math.floor(coordinate), t = coordinate - segment;
  const p = [-1, 0, 1, 2].map(offset => motionRandom(seed + channel * 593, segment + offset));
  return .5 * (2*p[1]! + (-p[0]!+p[2]!)*t + (2*p[0]!-5*p[1]!+4*p[2]!-p[3]!)*t*t + (-p[0]!+3*p[1]!-3*p[2]!+p[3]!)*t*t*t);
}
export function flightLocation(life: FlightLife, input: FlightInput, projection: GalaxyProjection): FlightLocation {
  const point = sampleArmStar(life.star, input.flowAt(input.time)), source = projectArm(point, projection);
  const before = armPosition(life.arm, life.star.lane, Math.max(.0001, point.phase - .001));
  const after = armPosition(life.arm, life.star.lane, Math.min(.9999, point.phase + .001));
  const heading = Math.atan2(after.y - before.y, after.x - before.x), c = Math.cos(heading), s = Math.sin(heading);
  const age = Math.max(0, input.time - (input.birthProgress === undefined ? life.born : 0));
  const birth = smooth(input.birthProgress ?? age / BIRTH_SECONDS), morph = Math.min(smooth(input.reveal), birth);
  const size = butterflySize(life.star, point.radius, projection, input.mobile), width = size * 2;
  const seed = input.seed + life.arm * 4099 + life.slot * 173 + life.generation * 7919;
  const period = 2.25 + motionRandom(seed, 157) * .70;
  const coordinate = age / period + motionRandom(seed, 151) * 7;
  const freedom = input.reduced ? 0 : input.birthProgress === undefined
    ? smooth((morph - .60) / .40) : smooth((input.birthProgress - .92) / .08);
  const normal = (spline(seed, coordinate, 0) * 2 - 1) * .65 * width * freedom;
  const tangent = (spline(seed, coordinate, 1) * 2 - 1) * .22 * width * freedom;
  const height = (.05 + spline(seed, coordinate, 2) * .10) * width * freedom;
  const dx = c * tangent - s * normal, dy = s * tangent + c * normal;
  return { x: source.x + dx, y: source.y + dy * projection.axisRatio - height * Math.sqrt(1 - projection.axisRatio ** 2),
    sourceX: source.x, sourceY: source.y, worldX: point.x, worldY: point.y,
    planeX: point.x * projection.radius + dx, planeY: point.y * projection.radius + dy,
    height, radius: point.radius, phase: point.phase, sourceHeading: heading, age, birth, morph, size, segment: Math.floor(coordinate) };
}
export function flightSample(life: FlightLife, input: FlightInput, projection: GalaxyProjection) {
  const at = flightLocation(life, input, projection);
  if (input.reduced || at.morph <= .60) return { ...at, heading: at.sourceHeading, bank: 0, flightPitch: 0 };
  const sample = (offset: number) => flightLocation(life, { ...input, time: input.time + offset }, projection);
  const a = sample(-.12), b = sample(-.06), c = sample(.06), d = sample(.12);
  const vx = d.planeX - b.planeX, vy = d.planeY - b.planeY;
  const ax = c.planeX - a.planeX, ay = c.planeY - a.planeY;
  const turn = Math.atan2(ax * vy - ay * vx, ax * vx + ay * vy);
  const moving = Math.hypot(vx, vy) > .025;
  return { ...at, heading: moving ? Math.atan2(vy, vx) : at.sourceHeading,
    bank: clamp(turn * .65, radians(18)),
    flightPitch: clamp(Math.atan2(d.height - b.height, Math.max(1, Math.hypot(vx, vy))) * .5, radians(8)) };
}
