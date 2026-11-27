import { sceneProgress, type Segment } from './timeline.ts';

type TimingPoint = { time: number; progress: number };

export function stepTiming(segments: readonly Segment[], from: string, to: string, start: number) {
  if (start !== sceneProgress(segments, from)) return;
  const index = segments.findIndex(segment => segment.kind === 'transition' &&
    ((segment.from.id === from && segment.to.id === to) || (segment.from.id === to && segment.to.id === from)));
  const transition = segments[index];
  if (transition?.kind !== 'transition' || !transition.timing) return;

  const { duration, cues } = transition.timing;
  const left = sceneProgress(segments, transition.from.id);
  const right = sceneProgress(segments, transition.to.id);
  const parts = { from: segments[index - 1]!, transition, to: segments[index + 1]! };
  const points: TimingPoint[] = [{ time: 0, progress: 0 }];
  for (const [part, q, seconds] of cues) {
    const { start, end } = parts[part];
    const progress = (start + q * (end - start) - left) / (right - left);
    points.push({ time: seconds / duration, progress });
  }
  points.push({ time: 1, progress: 1 });

  const rates = points.slice(1).map((point, index) => {
    const previous = points[index]!;
    if (!(point.time > previous.time && point.progress > previous.progress)) {
      throw new Error('Out-of-order timing cue for ' + transition.to.id);
    }
    return (point.progress - previous.progress) / (point.time - previous.time);
  });
  // Adjacent intervals share a tangent. A harmonic mean limits overshoot while
  // zero endpoint tangents let the scene settle without pausing at interior cues.
  const tangents = points.map((_, index) => index > 0 && index < rates.length
    ? 2 / (1 / rates[index - 1]! + 1 / rates[index]!)
    : 0);

  function forward(time: number): number {
    if (time <= 0) return 0;
    if (time >= 1) return 1;
    const index = points.findIndex(point => time < point.time) - 1;
    const a = points[index]!;
    const b = points[index + 1]!;
    const width = b.time - a.time;
    const u = (time - a.time) / width;
    const remaining = 1 - u;
    const blend = u * u * (3 - 2 * u);
    return a.progress + (b.progress - a.progress) * blend
      + width * u * remaining * (remaining * tangents[index]! - u * tangents[index + 1]!);
  }

  return { duration, ease: from === transition.from.id ? forward : (time: number) => 1 - forward(1 - time) };
}
