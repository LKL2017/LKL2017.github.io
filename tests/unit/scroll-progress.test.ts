import test from 'node:test';
import assert from 'node:assert/strict';
import { ScrollProgress } from '../../src/story/scroll-progress.ts';

test('every sliding window caps total distance even through consecutive reversals', () => {
  const throttle = new ScrollProgress();
  const limit = .025;
  throttle.reset(.5);
  const samples = [0, ...Array.from({ length: 120 }, (_, index) => (index + 1) * 16.7)]
    .map(at => ({ at, progress: throttle.advance(at % 115 < 65 ? 1 : 0, at, limit) }));

  const steps = samples.slice(1).map(({ at, progress }, index) => ({
    at, distance: progress - samples[index]!.progress,
  }));
  assert.ok(steps.some(step => step.distance > 0));
  assert.ok(steps.some(step => step.distance < 0));
  for (const { at } of steps) {
    const travelled = steps.filter(step => at - step.at >= 0 && at - step.at < 200)
      .reduce((sum, step) => sum + Math.abs(step.distance), 0);
    assert.ok(travelled <= limit + 1e-12);
  }
});

test('small changes settle, and an idle frame or direct seek cannot release an input backlog', () => {
  const throttle = new ScrollProgress();
  throttle.reset(.5);
  assert.equal(throttle.advance(.5, 100, .025), .5);
  assert.equal(throttle.advance(.501, 116, .025), .501);
  const afterIdle = throttle.advance(1, 10116, .025);
  assert.ok(afterIdle > .501 && afterIdle < .506);
  assert.ok(throttle.advance(0, 10132, .025) < afterIdle);
  throttle.reset(.9);
  assert.equal(throttle.advance(.9, 10133, .025), .9);
  assert.ok(throttle.advance(.89, 10150, .025) < .9);
});
