import type { GalaxyFrame } from './backdrop.ts';
import type { GalaxyStar } from './galaxy.ts';
import { RIBBON_PALETTES } from './palettes.ts';

const ramp = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const rgb = (hex: string) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
export function starAppearance(star: GalaxyStar, phase: number, radius: number, frame: GalaxyFrame) {
  const { settings } = frame;
  let color = [...star.color];
  if (star.color[0] >= .95 && star.color[2] < .6) color = color.map((v, i) => v + ([.66, .78, 1][i]! - v) * ramp(.14, .28, radius));
  color = color.map(v => v + (1 - v) * .65);
  const tint = ramp(.16, .28, radius) * settings.coreTintAmount;
  let target: number[];
  if (settings.ribbonPalette === 'solid') target = rgb(settings.coreTint);
  else {
    const coordinate = (phase - frame.ribbonPhase) / settings.ribbonWidth + star.arm * .125;
    const slot = (coordinate - Math.floor(coordinate)) * 4, index = Math.floor(slot);
    const palette = RIBBON_PALETTES[settings.ribbonPalette].colors;
    const a = rgb(palette[index]!), b = rgb(palette[(index + 1) % 4]!);
    const blend = ramp(.12, .88, slot - index);
    target = a.map((v, i) => v + (b[i]! - v) * blend);
  }
  color = color.map((v, i) => v + (target[i]! - v) * tint);
  const pulse = settings.twinkleFloor + (1 - settings.twinkleFloor) * (.5 + .5 * Math.sin(frame.twinkleTime * (1 + star.phase * .1) + star.phase));
  return { color, alpha: star.alpha * pulse * settings.starBrightness };
}
