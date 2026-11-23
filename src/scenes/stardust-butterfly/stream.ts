import { butterflySourcePools, type GalaxyStar } from '../../visuals/galaxy/galaxy.ts';
import { armPosition, fract, projectArm, sampleArmStar, type GalaxyProjection } from '../../visuals/galaxy/sampling.ts';
import { flightLocation, flightSample, type FlightInput } from './flight.ts';
import { BIRTH_SECONDS, birthOffsets, clamp01, motionRandom } from './motion.ts';
import { flightPose, projectWing, wingBoundary } from './pose.ts';

export { BIRTH_SECONDS, BUTTERFLIES_PER_ARM, butterflySize, clamp01, smooth } from './motion.ts';
export interface ButterflyLife {
  slot: number; arm: number; generation: number; id: number; star: GalaxyStar;
  created: number; born: number; until: number; bornPhase: number; bornFlow: number; cycle: number;
}
export interface ButterflyActor extends ButterflyLife {
  phase: number; age: number; x: number; y: number; sourceX: number; sourceY: number;
  worldX: number; worldY: number; radius: number; heading: number; sourceHeading: number;
  curvature: number; birth: number; morph: number; bank: number; flightPitch: number;
  size: number; height: number; segment: number; waiting: boolean;
}
export interface ButterflyInput extends FlightInput { activationTime: number; clockKey: string }
const rate = (star: GalaxyStar) => .85 + star.rank * .30;
const contours = [false, true].flatMap(hind => [-1, 1].flatMap(side =>
  Array.from({ length: 13 }, (_, i) => { const p = wingBoundary(hind, i / 12); return { x: p[0] * side, y: p[1], side, hind }; })));

/** Ten bounded actors. Births and departures are sampled from absolute scene
 * time, so stopping the star current does not stop their own flight. */
export class ButterflyStream {
  private pools: ReturnType<typeof butterflySourcePools>;
  private current: ButterflyLife[] = [];
  private history: ButterflyLife[][] = [];
  private projection: GalaxyProjection;
  private input?: ButterflyInput;
  private epoch = NaN;
  private horizon = -Infinity;
  private scrollDuration = 0;

  constructor(points: readonly GalaxyStar[], projection: GalaxyProjection, privateSeed = 20261120) {
    this.projection = projection;
    this.seed = privateSeed;
    this.pools = butterflySourcePools(points);
  }
  private seed: number;
  private inside(x: number, y: number, margin: number) {
    return x >= -margin && x <= this.projection.width + margin && y >= -margin && y <= this.projection.height + margin;
  }
  private at(life: ButterflyLife, time: number, detailed = true) {
    const input = { ...this.input!, time, reveal: 1, seed: this.seed };
    return detailed ? flightSample(life, input, this.projection) : flightLocation(life, input, this.projection);
  }
  private offscreen(life: ButterflyLife, time: number): boolean {
    const at = this.at(life, time, false), { width, height } = this.projection;
    if (this.inside(at.x, at.y, -2)) return false;
    const outer = at.size * 1.8;
    if (!this.inside(at.x, at.y, outer)) return true;
    const sampled = flightSample(life, { ...this.input!, time, reveal: 1, seed: this.seed }, this.projection);
    const actor: ButterflyActor = { ...life, ...sampled, curvature: 1 / Math.max(.25, sampled.radius), waiting: false };
    const pose = flightPose(actor, time, 1, this.projection, this.input!.mobile, this.input!.reduced);
    let minX = at.x - 1, maxX = at.x + 1, minY = at.y - 1, maxY = at.y + 1;
    // Envelope across a wingbeat: a folded wing touching the edge must not
    // retire an actor whose next downstroke would still be visible.
    for (const flap of [-.55, .35, 1.30]) for (const point of contours) {
      const p = projectWing(point.x, point.y, point.side, point.hind, { ...pose, flap }, this.projection);
      minX = Math.min(minX, at.x + p.x - 2); maxX = Math.max(maxX, at.x + p.x + 2);
      minY = Math.min(minY, at.y + p.y - 2); maxY = Math.max(maxY, at.y + p.y + 2);
    }
    return maxX < 0 || minX > width || maxY < 0 || minY > height;
  }
  private exitTime(life: ButterflyLife, from = life.born): number {
    const start = Math.max(from, life.born);
    const clock = this.input!.flowAt;
    const speed = Math.abs(clock(Math.max(0, start) + 1) - clock(Math.max(0, start)));
    if (speed < 1e-8) {
      const at = this.at(life, start, false);
      // A stopped anchor away from the edge cannot leave its bounded flight tube.
      if (this.inside(at.sourceX, at.sourceY, -at.size * 3)) return Infinity;
    }
    const limit = start + Math.min(3000, 1.25 / Math.max(speed, .0005));
    let outsideSince: number | undefined;
    for (let t = start; t <= limit;) {
      const phase = life.star.flowPhase + clock(t) * rate(life.star);
      if (Math.floor(phase) > life.cycle) return t;
      const outside = this.offscreen(life, t);
      if (outside) {
        outsideSince ??= t;
        if (t - outsideSince >= .25 - 1e-8) return t;
      } else outsideSince = undefined;
      t += outsideSince === undefined ? .20 : .05;
    }
    return Infinity;
  }
  private choose(arm: number, slot: number, created: number, born: number, generation: number, target = .205, followDeparture = true): ButterflyLife {
    const flow = this.input!.flowAt(born);
    const used = new Set(this.current.filter(item => item.slot !== slot && item.arm === arm).map(item => item.id));
    // An already transformed star stays consumed until its own ordinary cycle
    // wraps, even if its butterfly has flown off while the star anchor is on screen.
    for (const events of this.history) for (const event of events) {
      if (event.arm === arm && event.born <= event.until && event.born <= born && Math.floor(event.star.flowPhase + flow * rate(event.star)) === event.cycle) used.add(event.id);
    }
    const options = this.pools[arm]!.flatMap(candidate => {
      if (used.has(candidate.id)) return [];
      const phase = fract(candidate.star.flowPhase + flow * rate(candidate.star));
      if (phase < .14 || phase > .86) return [];
      const p = projectArm(armPosition(arm, candidate.star.lane, phase), this.projection);
      if (!this.inside(p.x, p.y, -20)) return [];
      const clearance = this.input!.mobile ? 72 : 120;
      const spacing = this.current.filter(item => item.arm === arm && item.slot !== slot).reduce((score, item) => {
        const other = this.at(item, born, false);
        return score + Math.max(0, clearance - Math.hypot(p.x - other.x, p.y - other.y)) * .008;
      }, 0);
      return [{ ...candidate, phase, score: Math.abs(phase - target) + spacing + motionRandom(this.seed + generation * 53 + slot, candidate.id) * .003 }];
    }).sort((a, b) => a.score - b.score);
    for (const candidate of options) {
      const life: ButterflyLife = { arm, slot, generation, id: candidate.id, star: candidate.star, created, born, until: Infinity,
        bornPhase: candidate.phase, bornFlow: flow, cycle: Math.floor(candidate.star.flowPhase + flow * rate(candidate.star)) };
      if (!followDeparture) return life;
      life.until = this.exitTime(life);
      if (life.until - born >= 2.8) return life;
    }
    throw new Error('No visible source star for butterfly arm ' + arm);
  }
  private initialize(input: ButterflyInput, followDeparture = true) {
    this.input = input; this.epoch = input.activationTime;
    this.current = []; this.history = []; this.horizon = -Infinity;
    for (let arm = 0; arm < 2; arm++) {
      const offsets = birthOffsets(this.seed, arm);
      for (let slot = 0; slot < 5; slot++) {
        const life = this.choose(arm, slot, this.epoch, this.epoch + offsets[slot]!, 0, .20 + slot * .115, followDeparture);
        this.current.push(life); this.history.push([life]);
      }
    }
  }
  sampleScroll(input: FlightInput): ButterflyActor[] {
    const progress = input.reduced ? Number(input.reveal >= .5) : input.reveal;
    if (progress <= 0) return [];
    if (this.scrollDuration === 0) {
      const initialFlow = input.flowAt(0);
      this.initialize({ ...input, flowAt: () => initialFlow, activationTime: 0, clockKey: '' }, false);
      this.scrollDuration = Math.max(...this.current.map(life => life.born)) + BIRTH_SECONDS;
    }
    const position = progress * this.scrollDuration;
    return this.current.map(life => {
      const birthProgress = clamp01((position - life.born) / BIRTH_SECONDS);
      const at = flightSample(life, { ...input, reveal: 1, birthProgress }, this.projection);
      return { ...life, ...at, curvature: 1 / Math.max(.25, at.radius), waiting: position < life.born };
    });
  }
  private extend(time: number) {
    if (time <= this.horizon) return;
    while (true) {
      let index = 0;
      this.current.forEach((event, i) => { if (event.until < this.current[index]!.until) index = i; });
      const old = this.current[index]!;
      if (old.until > time) break;
      const wait = .15 + motionRandom(this.seed + old.arm * 193 + old.slot * 67, old.generation + 1) * .30;
      const next = this.choose(old.arm, old.slot, old.until, old.until + wait, old.generation + 1);
      this.current[index] = next; this.history[index]!.push(next);
      if (this.history[index]!.length > 512) this.history[index]!.splice(0, 256);
    }
    this.horizon = time;
  }
  sample(input: ButterflyInput): ButterflyActor[] {
    if (input.activationTime !== this.epoch || this.history.some(events => events[0]!.created > input.time && events[0]!.generation > 0)) this.initialize(input);
    else if (this.input?.clockKey !== input.clockKey) {
      this.input = input; this.replan(input.time);
    }
    this.input = input;
    this.extend(input.time);
    return this.history.map(events => {
      const life = events.findLast(item => item.created <= input.time) ?? events[0]!;
      const at = flightSample(life, { ...input, seed: this.seed }, this.projection);
      return { ...life, ...at, curvature: 1 / Math.max(.25, at.radius), waiting: input.time < life.born };
    });
  }
  retiredSources(time: number): { id: number; amount: number }[] {
    if (!this.input) return [];
    const flow = this.input.flowAt(time), ids = new Set<number>();
    for (const events of this.history) for (const life of events) {
      if (life.until > time || life.born > life.until || life.born > time || Math.floor(life.star.flowPhase + flow * rate(life.star)) !== life.cycle) continue;
      const point = projectArm(sampleArmStar(life.star, flow), this.projection);
      if (this.inside(point.x, point.y, life.star.size * 3.2)) ids.add(life.id);
    }
    return [...ids].map(id => ({ id, amount: 1 }));
  }
  private replan(time: number) {
    this.current = this.history.map(events => events.findLast(item => item.created <= time) ?? events[0]!);
    this.history = this.history.map((events, i) => events.filter(item => item.created <= time || item === this.current[i]));
    this.horizon = time;
    this.current.forEach((life, i) => {
      const at = this.at(life, Math.max(time, life.born), false);
      if (this.inside(at.x, at.y, at.size * 1.8)) life.until = this.exitTime(life, time);
      else {
        const born = life.born > time ? life.born : time + .25;
        const next = this.choose(life.arm, life.slot, time, born, life.generation + 1);
        life.until = time; this.current[i] = next; this.history[i]!.push(next);
      }
    });
  }
  resize(projection: GalaxyProjection, time: number) {
    this.projection = projection;
    if (this.input) { this.extend(time); this.replan(time); }
  }
}
