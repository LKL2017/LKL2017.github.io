import { RIBBON_PALETTES, type RibbonPalette } from './palettes.ts';

export interface StarfieldSettings {
  flowSpeed: number;
  inclinationDegrees: number;
  twinkleSpeed: number;
  twinkleFloor: number;
  starBrightness: number;
  galaxyScale: number;
  coreTint: string;
  coreTintAmount: number;
  ribbonPalette: RibbonPalette;
  ribbonWidth: number;
  ribbonSpeed: number;
}
type NumericSetting = { [K in keyof StarfieldSettings]: StarfieldSettings[K] extends number ? K : never }[keyof StarfieldSettings];
export interface StarfieldControl {
  key: NumericSetting; label: string; min: number; max: number; step: number;
  rebuild: 'none';
}
export const STARFIELD_DEFAULTS: Readonly<StarfieldSettings> = Object.freeze({
  flowSpeed: .005, inclinationDegrees: 52,
  twinkleSpeed: 1.3, twinkleFloor: .48, starBrightness: 1, galaxyScale: 1,
  coreTint: '#84a9ff', coreTintAmount: .8,
  ribbonPalette: 'blue-violet', ribbonWidth: 1, ribbonSpeed: 1,
});
export const STARFIELD_CONTROLS: readonly StarfieldControl[] = [
  { key: 'inclinationDegrees', label: '盘面倾斜角度', min: 35, max: 65, step: 1, rebuild: 'none' },
  { key: 'flowSpeed', label: '星点向外流动速度', min: 0, max: .02, step: .001, rebuild: 'none' },
  { key: 'twinkleSpeed', label: '星点闪烁速度', min: 0, max: 3, step: .1, rebuild: 'none' },
  { key: 'twinkleFloor', label: '星点最低亮度', min: .1, max: 1, step: .05, rebuild: 'none' },
  { key: 'starBrightness', label: '恒星亮度', min: 0, max: 2, step: .05, rebuild: 'none' },
  { key: 'galaxyScale', label: '星系铺满尺度', min: .65, max: 1.6, step: .05, rebuild: 'none' },
  { key: 'coreTintAmount', label: '亮芯染色强度', min: 0, max: 1, step: .01, rebuild: 'none' },
  { key: 'ribbonWidth', label: '色段宽度', min: .5, max: 2, step: .05, rebuild: 'none' },
  { key: 'ribbonSpeed', label: '颜色流动速度', min: 0, max: 3, step: .05, rebuild: 'none' },
];
export interface StarfieldStatus { state: 'preparing' | 'ready' | 'error'; message: string; starCount?: number; canvasSize?: [number, number] }
type Listener = (next: Readonly<StarfieldSettings>, changed: readonly (keyof StarfieldSettings)[]) => void;
let settings = STARFIELD_DEFAULTS;
let status: StarfieldStatus = { state: 'preparing', message: '正在准备 Galaxy' };
const listeners = new Set<Listener>();
const statusListeners = new Set<() => void>();
export function reportStarfieldStatus(next: StarfieldStatus): void { status = next; for (const listener of statusListeners) listener(); }
export const starfieldTuning = {
  controls: STARFIELD_CONTROLS,
  snapshot: (): StarfieldSettings => ({ ...settings }),
  status: (): StarfieldStatus => ({ ...status }),
  update(patch: Partial<StarfieldSettings>): void {
    const next = { ...settings };
    const changed: (keyof StarfieldSettings)[] = [];
    for (const control of STARFIELD_CONTROLS) {
      const value = patch[control.key];
      if (value === undefined || !Number.isFinite(value)) continue;
      const bounded = Math.max(control.min, Math.min(control.max, value));
      if (bounded === next[control.key]) continue;
      next[control.key] = bounded; changed.push(control.key);
    }
    for (const key of ['coreTint'] as const) {
      const value = patch[key];
      if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) continue;
      const color = value.toLowerCase();
      if (color === next[key]) continue;
      next[key] = color; changed.push(key);
    }
    if (patch.ribbonPalette === 'solid' || (typeof patch.ribbonPalette === 'string' && Object.hasOwn(RIBBON_PALETTES, patch.ribbonPalette))) {
      if (patch.ribbonPalette !== next.ribbonPalette) { next.ribbonPalette = patch.ribbonPalette; changed.push('ribbonPalette'); }
    }
    if (!changed.length) return;
    settings = Object.freeze(next);
    for (const listener of listeners) listener(settings, changed);
  },
  reset(): void { this.update({ ...STARFIELD_DEFAULTS }); },
  subscribe(listener: Listener): () => void { listeners.add(listener); return () => { listeners.delete(listener); }; },
  subscribeStatus(listener: () => void): () => void { statusListeners.add(listener); return () => { statusListeners.delete(listener); }; },
};
