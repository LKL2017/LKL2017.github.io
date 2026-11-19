import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleEntrance, STARFIELD_ENTRANCE } from '../../src/scenes/starfield/entrance.ts';

test('entrance unfolds monotonically, settles at the original speed and rewinds exactly', () => {
  const first = sampleEntrance(0), end = sampleEntrance(STARFIELD_ENTRANCE.duration);
  assert.equal(first.radius, .04);
  assert.equal(first.flowTime, 0);
  assert.equal(end.progress, 1);
  assert.equal(end.radius, STARFIELD_ENTRANCE.fullRadius);
  assert.equal(end.frontGain, 0);
  let previous = first;
  for (let t = .02; t <= 3; t += .02) {
    const next = sampleEntrance(t);
    assert.ok(next.radius >= previous.radius);
    assert.ok(next.flowTime > previous.flowTime);
    previous = next;
  }
  const d = STARFIELD_ENTRANCE.duration, epsilon = .0001;
  const speedBefore = (end.flowTime - sampleEntrance(d-epsilon).flowTime) / epsilon;
  const speedAfter = (sampleEntrance(d+epsilon).flowTime - end.flowTime) / epsilon;
  assert.ok(Math.abs(speedBefore-1)<.0001 && Math.abs(speedAfter-1)<.0001);
  assert.ok(Math.abs(sampleEntrance(20).flowTime - sampleEntrance(10).flowTime - 10) < 1e-9);
  assert.deepEqual(sampleEntrance(0), first);
});

test('reduced motion starts fully unfolded and has steady flow when explicitly played', () => {
  const first = sampleEntrance(0,true), later = sampleEntrance(1,true);
  assert.equal(first.progress,1);
  assert.equal(first.radius,STARFIELD_ENTRANCE.fullRadius);
  assert.equal(first.frontGain,0);
  assert.ok(Math.abs(later.flowTime-first.flowTime-1)<1e-9);
});
