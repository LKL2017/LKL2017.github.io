import test from 'node:test';
import assert from 'node:assert/strict';
import { generateGalaxy } from '../../src/visuals/galaxy/galaxy.ts';
import { GALAXY_SEED, galaxyProjection, projectArm, sampleArmStar } from '../../src/visuals/galaxy/sampling.ts';
import { STARFIELD_DEFAULTS } from '../../src/visuals/galaxy/settings.ts';
import { ButterflyStream, type ButterflyInput } from '../../src/scenes/stardust-butterfly/stream.ts';
import { flightLocation, flightSample } from '../../src/scenes/stardust-butterfly/flight.ts';
import { birthOffsets, butterflySize } from '../../src/scenes/stardust-butterfly/motion.ts';
import { flightPose, projectWing } from '../../src/scenes/stardust-butterfly/pose.ts';

const points = generateGalaxy(GALAXY_SEED);
const projection = (width = 1440, height = 900) => galaxyProjection({ width, height, mobile: width <= 700 }, STARFIELD_DEFAULTS);
const input = (time: number, mobile = false): ButterflyInput => ({ time, activationTime: 2.9, flowAt: t => (t + 5.8) * .005,
  clockKey: 'default', seed: 20261120, reveal: 1, mobile, reduced: false });

test('each arm retains five distinct real source stars on the exact original outward trajectory', () => {
  for (const [w, h] of [[1440,900],[390,844],[844,390],[320,700]]) {
    const p = projection(w, h), stream = new ButterflyStream(points, p);
    for (let t = 3; t <= 200; t += 3.7) {
      const frame = input(t, w! <= 700), actors = stream.sample(frame);
      assert.deepEqual([0, 1].map(arm => actors.filter(a => a.arm === arm).length), [5,5]);
      assert.equal(new Set(actors.map(a => a.id)).size, 10);
      for (const actor of actors) {
        assert.equal(actor.star, points[actor.id]); assert.equal(actor.star.population, 'arm');
        const original = projectArm(sampleArmStar(actor.star, frame.flowAt(t)), p);
        assert.equal(actor.sourceX, original.x); assert.equal(actor.sourceY, original.y);
        assert.ok(Number.isFinite(actor.heading));
        assert.ok(Math.abs(actor.bank) <= Math.PI / 10 && Math.abs(actor.flightPitch) <= Math.PI / 22.5);
      }
    }
  }
});

test('births use seeded environmental stagger, preserve 1.6 second morph and reverse to the moving source', () => {
  const stream = new ButterflyStream(points, projection()), actors = stream.sample(input(2.9));
  for (const arm of [0, 1]) {
    const times = actors.filter(a => a.arm === arm).map(a => a.born - 2.9);
    assert.deepEqual(times.map(t => Math.round(t * 1e8)), birthOffsets(20261120, arm).map(t => Math.round(t * 1e8)));
    for (let i = 1; i < times.length; i++) assert.ok(times[i]! - times[i-1]! >= .7 && times[i]! - times[i-1]! <= 1.1);
  }
  assert.ok(actors.every(a => a.waiting && a.morph === 0 && a.x === a.sourceX && a.y === a.sourceY));
  const first = actors[0]!;
  const at = (time: number, reveal = 1) => stream.sample({ ...input(time), reveal })[0]!;
  assert.ok(Math.abs(at(first.born + .8).birth - .5) < 1e-10);
  assert.equal(at(first.born + 1.6).morph, 1);
  const recalled = at(first.born + 3, 0);
  assert.equal(recalled.x, recalled.sourceX); assert.equal(recalled.y, recalled.sourceY);
  assert.ok(stream.sample(input(first.born + .8)).some(a => a.waiting));
});

test('local paths move while star flow is stopped and cross segment boundaries continuously', () => {
  const p = projection(), actor = new ButterflyStream(points, p).sample(input(9))[0]!;
  const frame = { ...input(9), flowAt: () => .06 };
  const a = flightSample(actor, frame, p), b = flightSample(actor, { ...frame, time: 10.5 }, p);
  assert.equal(a.sourceX, b.sourceX); assert.equal(a.sourceY, b.sourceY);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 5);
  assert.ok(Math.abs(a.heading - b.heading) > .05);
  // Locate a random-access spline join, then compare velocity on either side.
  let lo = 9, hi = 13;
  const segment = flightLocation(actor, { ...frame, time: lo }, p).segment;
  while (hi - lo > 1e-9) {
    const t = (hi + lo) / 2;
    if (flightLocation(actor, { ...frame, time: t }, p).segment === segment) lo = t; else hi = t;
  }
  const dt = .0001, before = flightLocation(actor, { ...frame, time: hi-dt }, p);
  const join = flightLocation(actor, { ...frame, time: hi }, p), after = flightLocation(actor, { ...frame, time: hi+dt }, p);
  assert.ok(Math.hypot((join.x-before.x)-(after.x-join.x), (join.y-before.y)-(after.y-join.y)) / dt < .02);
});

test('lifecycle sampling survives backward seeks and a direct jump without frame history', () => {
  const stream = new ButterflyStream(points, projection());
  const first = stream.sample(input(9)); stream.sample(input(1000));
  assert.deepEqual(stream.sample(input(9)), first);
  assert.deepEqual(new ButterflyStream(points, projection()).sample(input(9)), first);
});

test('complete departure renews only one slot after a short wait and consumes the old source', () => {
  const stream = new ButterflyStream(points, projection());
  const before = stream.sample(input(9)), outgoing = before.reduce((a, b) => a.until < b.until ? a : b);
  const after = stream.sample(input(outgoing.until + 1e-8));
  const replacement = after.find(a => a.arm === outgoing.arm && a.slot === outgoing.slot)!;
  assert.notEqual(replacement.id, outgoing.id); assert.equal(replacement.generation, outgoing.generation + 1);
  assert.ok(replacement.waiting && replacement.morph === 0);
  assert.ok(replacement.born-outgoing.until >= .15 && replacement.born-outgoing.until <= .45);
  assert.equal(after.filter(a => before.some(b => b.id === a.id)).length, 9);
  const full = stream.sample(input(replacement.born + 1.6)).find(a => a.arm === replacement.arm && a.slot === replacement.slot)!;
  assert.equal(full.morph, 1);
  // Find an autonomous departure while its original star is still visible.
  const mobile = new ButterflyStream(points, projection(390,844));
  let retained = false;
  for (let time = 10; time < 150; time += .25) {
    mobile.sample(input(time, true));
    const masks = mobile.retiredSources(time);
    if (masks.length) { retained = true; assert.equal(new Set(masks.map(m => m.id)).size, masks.length); break; }
  }
  assert.ok(retained);
});

test('accepted flexible wingbeat and opening stay continuous; final sizes grow by the requested factors', () => {
  const p = projection(), actor = new ButterflyStream(points, p).sample(input(9))[0]!;
  const a = flightPose(actor, 7, 1, p, false), b = flightPose(actor, 7.07, 1, p, false);
  const tipA = projectWing(.85, -.55, 1, false, a, p), tipB = projectWing(.85, -.55, 1, false, b, p);
  assert.ok(Math.abs(tipA.z - tipB.z) > 1); assert.ok(Math.abs(tipA.y - tipB.y) > .5);
  assert.deepEqual(projectWing(.035, .04, 1, false, a, p), projectWing(.035, .04, 1, true, a, p));
  assert.ok(Math.abs(flightPose(actor, 7, .99999, p, false).flap - a.flap) < .000001);
  const calm = flightPose(actor, 7, 1, p, false, true), later = flightPose(actor, 30, 1, p, false, true);
  assert.deepEqual(projectWing(.85, -.55, 1, false, calm, p), projectWing(.85, -.55, 1, false, later, p));
  const factor = (.87 + actor.star.rank * .5) * (.88 + Math.min(.9, actor.radius) * .2);
  assert.ok(Math.abs(butterflySize(actor.star, actor.radius, p, false) / (24.3 * factor) - 1.3) < 1e-10);
  assert.ok(Math.abs(butterflySize(actor.star, actor.radius, projection(390,844), true) / (17 * factor) - 1.25) < 1e-10);
});

test('resize keeps visible identities and works after a backward seek; stopping flow keeps finite flight', () => {
  const stream = new ButterflyStream(points, projection()), before = stream.sample(input(9));
  stream.sample(input(200));
  const next = projection(1280, 800); stream.resize(next, 9);
  const after = stream.sample(input(9));
  for (const old of before) {
    const at = flightLocation(old, input(9), next);
    if (at.x > 50 && at.x < next.width-50 && at.y > 50 && at.y < next.height-50) {
      const retained = after.find(a => a.arm === old.arm && a.slot === old.slot)!;
      assert.equal(retained.id, old.id); assert.equal(retained.born, old.born);
    }
  }
  for (let time = 9; time < 20; time += .4) {
    const stopped = stream.sample({ ...input(time), flowAt: () => .074, clockKey: 'stopped' });
    assert.equal(stopped.length, 10); assert.ok(stopped.every(a => Number.isFinite(a.x+a.y+a.heading)));
  }
});
