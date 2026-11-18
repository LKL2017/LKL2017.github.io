export interface StarfieldSettings {
  rotationSpeed: number;
  inclinationDegrees: number;
  nebulaSpeed: number;
  nebulaIntensity: number;
  twinkleSpeed: number;
  twinkleFloor: number;
  starBrightness: number;
  galaxyScale: number;
}
export interface StarfieldControl {
  key: keyof StarfieldSettings; label: string; min: number; max: number; step: number;
  rebuild: 'none';
}
export const STARFIELD_DEFAULTS: Readonly<StarfieldSettings> = Object.freeze({
  rotationSpeed: .0028, inclinationDegrees: 52, nebulaSpeed: .010, nebulaIntensity: .85,
  twinkleSpeed: 1.3, twinkleFloor: .48, starBrightness: 1, galaxyScale: 1,
});
export const STARFIELD_CONTROLS: readonly StarfieldControl[] = [
  { key: 'inclinationDegrees', label: '盘面倾斜角度', min: 35, max: 65, step: 1, rebuild: 'none' },
  { key: 'rotationSpeed', label: '星系旋转速度', min: 0, max: .012, step: .0002, rebuild: 'none' },
  { key: 'nebulaSpeed', label: '云纹变化速度', min: 0, max: .04, step: .001, rebuild: 'none' },
  { key: 'nebulaIntensity', label: '彩色星云亮度', min: .1, max: 1.5, step: .05, rebuild: 'none' },
  { key: 'twinkleSpeed', label: '星点闪烁速度', min: 0, max: 3, step: .1, rebuild: 'none' },
  { key: 'twinkleFloor', label: '星点最低亮度', min: .1, max: 1, step: .05, rebuild: 'none' },
  { key: 'starBrightness', label: '恒星亮度', min: .2, max: 2, step: .05, rebuild: 'none' },
  { key: 'galaxyScale', label: '星系铺满尺度', min: .65, max: 1.6, step: .05, rebuild: 'none' },
];
export interface StarfieldStatus { state: 'preparing' | 'ready' | 'error'; message: string; starCount?: number; cloudSize?: [number, number]; starSize?: [number, number]; pixels?: number }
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
    if (!changed.length) return;
    settings = Object.freeze(next);
    for (const listener of listeners) listener(settings, changed);
  },
  reset(): void { this.update({ ...STARFIELD_DEFAULTS }); },
  subscribe(listener: Listener): () => void { listeners.add(listener); return () => { listeners.delete(listener); }; },
  subscribeStatus(listener: () => void): () => void { statusListeners.add(listener); return () => { statusListeners.delete(listener); }; },
};
