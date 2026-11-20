import test from 'node:test';
import assert from 'node:assert/strict';
import { compileTimeline, sampleTimeline, sceneProgress, resourceWindow } from '../../src/story/timeline.ts';
import type { SceneDefinition, StoryManifest } from '../../src/engine/contracts.ts';
import { measureViewport } from '../../src/engine/budget.ts';

function scene(id: string, weight: number): SceneDefinition {
  return { id, weight, title: id, description: '', checkpoint: 0.6, seed: 1, poster: '',
    load: async () => { throw new Error('Not needed for timeline tests'); } };
}
test('one scene covers both endpoints and can seek to its checkpoint', () => {
  const segments = compileTimeline({ scenes: [scene('only', 2)], transitions: [] });
  assert.equal(segments.length, 1);
  assert.equal(sampleTimeline(segments, 0).layers[0]?.q, 0);
  assert.equal(sampleTimeline(segments, 1).layers[0]?.q, 1);
  assert.equal(sceneProgress(segments, 'only'), 0.6);
});
test('unequal weights have continuous half-open boundaries and reversible sampling', () => {
  const manifest: StoryManifest = { scenes: [scene('a', 1), scene('b', 3)], transitions: [
    { from: 'a', to: 'b', weight: 1, kind: 'crossfade' },
  ] };
  const segments = compileTimeline(manifest);
  assert.deepEqual(segments.map(({ start, end }) => [start, end]), [[0, 0.2], [0.2, 0.4], [0.4, 1]]);
  assert.equal(sampleTimeline(segments, 0.2).segment.kind, 'transition');
  assert.equal(sampleTimeline(segments, 0.4).scene.id, 'b');
  assert.ok(Math.abs(sampleTimeline(segments, 0.3).layers[1]!.opacity - 0.5) < 1e-12);
  const checkpoint = sceneProgress(segments, 'b', 0.7);
  const before = sampleTimeline(segments, checkpoint);
  sampleTimeline(segments, 1);
  assert.deepEqual(sampleTimeline(segments, checkpoint), before);
  assert.deepEqual(resourceWindow(segments, sampleTimeline(segments, 0)), ['a', 'b']);
});
test('reorder or remove the middle scene without fixed chapter indices', () => {
  for (const scenes of [[scene('c', 2), scene('a', 1)], [scene('a', 1), scene('c', 2)]]) {
    const segments = compileTimeline({ scenes, transitions: [] });
    assert.equal(sampleTimeline(segments, 0).scene.id, scenes[0]!.id);
    assert.equal(sampleTimeline(segments, 1).scene.id, scenes[1]!.id);
    assert.equal(sampleTimeline(segments, sceneProgress(segments, 'c')).scene.id, 'c');
    assert.ok(sampleTimeline(segments, sceneProgress(segments, 'c')).local > 0.59);
  }
});
test('invalid weights, duplicate ids and missing edge endpoints fail explicitly', () => {
  assert.throws(() => compileTimeline({ scenes: [], transitions: [] }));
  for (const weight of [0, -1, NaN, Infinity]) {
    assert.throws(() => compileTimeline({ scenes: [scene('a', weight)], transitions: [] }));
  }
  assert.throws(() => compileTimeline({ scenes: [scene('a', 1), scene('a', 2)], transitions: [] }));
  assert.throws(() => compileTimeline({ scenes: [scene('a', 1)], transitions: [
    { from: 'a', to: 'missing', weight: 1, kind: 'crossfade' },
  ] }));
});
test('DPR budget includes peak three-surface composition on small and huge screens', () => {
  for (const [w, h, dpr] of [[390, 844, 3], [1440, 900, 2], [3840, 2160, 2], [32000, 18000, 4]]) {
    const viewport = measureViewport(w!, h!, dpr!, 'balanced');
    const pixels = Math.ceil(viewport.width * viewport.density) * Math.ceil(viewport.height * viewport.density) * 3;
    assert.ok(pixels <= viewport.pixelBudget, String(pixels));
    assert.ok(viewport.density <= 1.5);
    assert.ok(measureViewport(w!, h!, dpr!, 'economy').density <= 1);
  }
});

test('decoded images reserve room before the peak canvas allocation', () => {
  const imagePixels = 1920 * 1439 + 96 * 96;
  for (const [w, h] of [[390, 844], [3840, 2160]]) {
    const viewport = measureViewport(w!, h!, 3, 'balanced', imagePixels);
    const surfaces = Math.ceil(viewport.width * viewport.density) * Math.ceil(viewport.height * viewport.density) * 3;
    assert.ok(surfaces + imagePixels <= viewport.pixelBudget);
  }
});

test('shared galaxy transition samples only its incoming view and exposes reversible morph progress', () => {
  const segments = compileTimeline({ scenes: [scene('sky', 2), scene('butterflies', 3)], transitions: [
    { from: 'sky', to: 'butterflies', weight: 1, kind: 'star-to-butterflies' },
  ] });
  const edge = segments[1]!;
  for (const e of [0, .5, .9, .5, 0]) {
    const sampled = sampleTimeline(segments, edge.start + (edge.end - edge.start) * e);
    assert.equal(sampled.layers.length, 1);
    assert.equal(sampled.layers[0]!.id, 'butterflies');
    assert.ok(Math.abs(sampled.layers[0]!.reveal! - e) < 1e-12);
    assert.deepEqual(resourceWindow(segments, sampled), ['sky','butterflies']);
  }
  assert.equal(sampleTimeline(segments, edge.end).layers[0]!.reveal, undefined);
});
