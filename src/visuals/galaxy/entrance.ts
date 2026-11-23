import { gsap } from 'gsap';

export const STARFIELD_ENTRANCE = { duration: 2.9, hold: .12, fullRadius: 1.36, boost: 6 } as const;
export const STARFIELD_CORE_END = .29;
export const STARFIELD_UNFOLD_END = .84;
const unfold = gsap.parseEase('power2.inOut');
const scrollUnfold = gsap.parseEase('power1.inOut');
const clamp = gsap.utils.clamp(0, 1);
const fade = (from: number, to: number, value: number) => scrollUnfold(clamp((value - from) / (to - from)));

export function storyStarfieldProgress(q: number, reducedMotion = false) {
  if (!reducedMotion) return q;
  if (q < STARFIELD_CORE_END * .5) return 0;
  if (q < (STARFIELD_CORE_END + STARFIELD_UNFOLD_END) * .5) return STARFIELD_CORE_END;
  return STARFIELD_UNFOLD_END;
}

export function sampleCoreOpening(q: number) {
  const core = clamp(q / STARFIELD_CORE_END);
  return {
    dustOpacity: 1 - fade(.28, .86, core),
    seedLight: fade(0, .22, core) * (1 - fade(.25, .53, core)),
    nucleusGain: fade(.12, .86, core),
    nucleusScale: .12 + .88 * fade(.22, 1, core),
    warmth: fade(.54, 1, core),
  };
}

export function sampleScrollEntrance(progress: number) {
  const q = clamp((progress - STARFIELD_CORE_END) / (STARFIELD_UNFOLD_END - STARFIELD_CORE_END));
  // Keep a visible leading edge for small scroll deltas, then ease the expansion.
  const radius = .025 + (STARFIELD_ENTRANCE.fullRadius - .025) * (.35 * q + .65 * scrollUnfold(q));
  return {
    radius,
    frontGain: Math.sin(q * Math.PI) * .35,
    flowTime: STARFIELD_ENTRANCE.duration * (1 + STARFIELD_ENTRANCE.boost / 3) * q,
  };
}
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
