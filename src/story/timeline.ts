import type { StoryManifest, SceneDefinition, TransitionDefinition } from '../engine/contracts.ts';
import { starToButterflies } from '../transitions/star-to-butterflies.ts';

type SceneSegment = { kind: 'scene'; scene: SceneDefinition; weight: number };
type BlendSegment = { kind: 'transition'; from: SceneDefinition; to: SceneDefinition; weight: number; effect: TransitionDefinition['kind'] };
export type Segment = (SceneSegment | BlendSegment) & { start: number; end: number };
export interface SceneSample { id: string; q: number; opacity: number; reveal?: number; departure?: number }
export interface StorySample {
  segment: Segment;
  local: number;
  layers: SceneSample[];
  scene: SceneDefinition;
  blackout?: boolean;
}
export const clamp = (value: number) => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));

export function compileTimeline(manifest: StoryManifest): Segment[] {
  if (!manifest.scenes.length) throw new Error('At least one scene is required');
  const ids = new Set<string>();
  for (const scene of manifest.scenes) {
    if (ids.has(scene.id)) throw new Error('Duplicate scene id: ' + scene.id);
    ids.add(scene.id);
    if (!(scene.weight > 0 && Number.isFinite(scene.weight))) throw new Error('Invalid scene weight');
    if (!Number.isFinite(scene.checkpoint) || scene.checkpoint < 0 || scene.checkpoint > 1) throw new Error('Invalid checkpoint');
  }
  for (const edge of manifest.transitions) {
    if (!(edge.weight > 0 && Number.isFinite(edge.weight))) throw new Error('Invalid transition weight');
    if (!ids.has(edge.from) || !ids.has(edge.to)) throw new Error('Transition references missing scene');
  }
  const pending: (SceneSegment | BlendSegment)[] = [];
  manifest.scenes.forEach((scene, index) => {
    pending.push({ kind: 'scene', scene, weight: scene.weight });
    const next = manifest.scenes[index + 1];
    if (!next) return;
    const edge = manifest.transitions.find((item) => item.from === scene.id && item.to === next.id);
    pending.push({ kind: 'transition', from: scene, to: next, weight: edge?.weight ?? 0.25, effect: edge?.kind ?? 'crossfade' });
  });
  const total = pending.reduce((sum, item) => sum + item.weight, 0);
  let offset = 0;
  return pending.map((item, index) => {
    const start = offset / total;
    offset += item.weight;
    return { ...item, start, end: index === pending.length - 1 ? 1 : offset / total };
  });
}
export function sampleTimeline(segments: readonly Segment[], progress: number): StorySample {
  const p = clamp(progress);
  const segment = segments.find((item) => p < item.end) ?? segments.at(-1);
  if (!segment) throw new Error('Empty timeline');
  const local = clamp((p - segment.start) / (segment.end - segment.start));
  if (segment.kind === 'scene') {
    return { segment, local, layers: [{ id: segment.scene.id, q: local, opacity: 1 }], scene: segment.scene };
  }
  const { from, to, effect } = segment;
  let layers: SceneSample[];
  switch (effect) {
    case 'star-to-butterflies':
      layers = starToButterflies(to.id, local);
      break;
    case 'butterfly-departure':
      layers = [{ id: from.id, q: 1, opacity: 1, departure: local }];
      break;
    case 'solar-eclipse':
    case 'rain-to-sea':
      layers = [{ id: to.id, q: 0, opacity: 1, reveal: local }];
      break;
    case 'sea-to-night': {
      const seaEnd = .47;
      const nightStart = .58;
      layers = local < .5
        ? [{ id: from.id, q: 1, opacity: 1, departure: clamp(local / seaEnd) }]
        : [{ id: to.id, q: 0, opacity: 1, reveal: clamp((local - nightStart) / (1 - nightStart)) }];
      return { segment, local, layers, scene: local < .5 ? from : to,
        blackout: local >= seaEnd && local <= nightStart };
    }
    case 'crossfade':
      layers = [{ id: from.id, q: 1, opacity: 1 }, { id: to.id, q: 0, opacity: local }];
      break;
  }
  return { segment, local, layers, scene: local < .5 ? from : to };
}
export function sceneProgress(segments: readonly Segment[], id: string, q?: number): number {
  const segment = segments.find((item) => item.kind === 'scene' && item.scene.id === id);
  if (!segment || segment.kind !== 'scene') throw new Error('Unknown scene: ' + id);
  return segment.start + clamp(q ?? segment.scene.checkpoint) * (segment.end - segment.start);
}
export function resourceWindow(segments: readonly Segment[], sample: StorySample): string[] {
  if (sample.segment.kind === 'transition') return [sample.segment.from.id, sample.segment.to.id];
  const ids = sample.layers.map((layer) => layer.id);
  if (ids.length === 2) return ids;
  const index = segments.indexOf(sample.segment);
  const next = segments.slice(index + 1).find((segment) => segment.kind === 'scene');
  if (next?.kind === 'scene') ids.push(next.scene.id);
  return ids;
}
