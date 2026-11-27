import assert from 'node:assert/strict';
import test from 'node:test';
import { manifest } from '../../src/story/manifest.ts';
import { compileTimeline, sampleTimeline, sceneProgress } from '../../src/story/timeline.ts';
import { stepTiming } from '../../src/story/step-timing.ts';

const segments = compileTimeline(manifest);

test('each chapter step passes its cues, eases through them, and retraces the same curve backward', () => {
  for (const [index, edge] of segments.entries()) {
    if (edge.kind !== 'transition') continue;
    const from = edge.from.id;
    const to = edge.to.id;
    const start = sceneProgress(segments, from);
    const end = sceneProgress(segments, to);
    const forward = stepTiming(segments, from, to, start)!;
    const backward = stepTiming(segments, to, from, end)!;
    assert.equal(forward.duration, backward.duration);
    assert.equal(forward.ease(0), 0);
    assert.equal(forward.ease(1), 1);
    const parts = { from: segments[index - 1]!, transition: edge, to: segments[index + 1]! };
    for (const [part, q, seconds] of edge.timing!.cues) {
      const time = seconds / forward.duration;
      const expected = parts[part].start + (parts[part].end - parts[part].start) * q;
      const position = forward.ease(time);
      assert(Math.abs(start + (end - start) * position - expected) < 1e-10);
      const before = (position - forward.ease(time - 1e-5)) / 1e-5;
      const after = (forward.ease(time + 1e-5) - position) / 1e-5;
      assert(before > 0 && Math.abs(before - after) < .002, to + ' changes speed abruptly at a cue');
    }
    let previous = 0;
    for (let frame = 1; frame <= 100; frame++) {
      const time = frame / 100;
      const forwardProgress = forward.ease(time);
      assert(forwardProgress >= previous && forwardProgress <= 1);
      assert(Math.abs(forwardProgress + backward.ease(1 - time) - 1) < 1e-10);
      previous = forwardProgress;
    }
    assert.equal(stepTiming(segments, from, to, start + (end - start) * .2), undefined);
  }
});

test('the sea and night share the drawing window through the star handoff', () => {
  const from = 'deep-sea-of-time';
  const to = 'deer-stargazing';
  const start = sceneProgress(segments, from);
  const end = sceneProgress(segments, to);
  const timing = stepTiming(segments, from, to, start)!;
  const middle = start + (end - start) * timing.ease(2 / timing.duration);
  const sample = sampleTimeline(segments, middle);
  assert.equal(sample.overlay, true);
  assert.equal(sample.layers[0]?.id, to);
  assert.equal(sample.layers[1]?.id, from);
  assert.equal(sample.layers[0]?.reveal, sample.layers[1]?.departure);
  const still = sampleTimeline(segments, middle, true);
  assert.equal(still.overlay, false);
  assert.deepEqual(still.layers.map(layer => layer.id), [still.scene.id]);
});
