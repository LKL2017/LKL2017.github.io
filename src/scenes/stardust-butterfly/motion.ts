import type { GalaxyStar } from '../../visuals/galaxy/galaxy.ts';
import type { GalaxyProjection } from '../../visuals/galaxy/sampling.ts';

export const BUTTERFLIES_PER_ARM = 5;
export const BIRTH_SECONDS = 1.6;
export const BUTTERFLY_SCALE = { desktop: 1.30, mobile: 1.25 } as const;
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const q = clamp01(x); return q * q * (3 - 2 * q); };
/** Random access, independent of rendering order and the number of sampled frames. */
export function motionRandom(seed: number, index: number): number {
  let n = Math.imul((seed ^ Math.imul(index + 17, 0x45d9f3b)) >>> 0, 0x85ebca6b);
  n ^= n >>> 13; n = Math.imul(n, 0xc2b2ae35); n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}
export function birthOffsets(seed: number, arm: number): number[] {
  let start = .15 + arm * .35;
  return Array.from({ length: BUTTERFLIES_PER_ARM }, (_, slot) => {
    if (slot) start += .70 + motionRandom(seed + arm * 193, slot) * .40;
    return start;
  });
}
export function butterflySize(star: GalaxyStar, radius: number, projection: GalaxyProjection, mobile: boolean) {
  const base = mobile ? 17 : Math.max(18, Math.min(27, Math.min(projection.width, projection.height) * .027));
  return base * (.87 + star.rank * .5) * (.88 + Math.min(.9, radius) * .2) * (mobile ? BUTTERFLY_SCALE.mobile : BUTTERFLY_SCALE.desktop);
}
