import { gsap } from 'gsap';

export const STARFIELD_ENTRANCE = { duration: 2.9, hold: .12, fullRadius: 1.36, boost: 6 } as const;
const unfold = gsap.parseEase('power2.inOut');
/** Absolute-time sampling; no tween, loop, or accumulated entrance state. */
export function sampleEntrance(time: number, reducedMotion = false) {
  const t = Math.max(0, time);
  const { duration, hold, fullRadius, boost } = STARFIELD_ENTRANCE;
  const progress = reducedMotion ? 1 : Math.min(1, Math.max(0, (t - hold) / (duration - hold)));
  const remaining = 1 - Math.min(1, t / duration);
  const extra = boost * duration / 3 * (reducedMotion ? 1 : 1 - remaining ** 3);
  return {
    progress,
    radius: .04 + (fullRadius - .04) * unfold(progress),
    frontGain: progress >= 1 ? 0 : Math.sin(progress * Math.PI) * .35,
    flowTime: t + extra,
  };
}
