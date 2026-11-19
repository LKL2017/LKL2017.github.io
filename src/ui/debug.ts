import type { Quality } from '../engine/contracts.ts';
import type { starfieldTuning } from '../scenes/starfield/settings.ts';
export interface DebugApi {
  snapshot: () => Record<string, unknown>;
  seek: (progress: number) => void;
  freezeTime: (value: number | undefined) => void;
  quality: (value: Quality) => void;
  fail: () => void;
  starfield?: typeof starfieldTuning;
}
declare global { interface Window { __STUDY__?: DebugApi } }
export function installDebug(api: DebugApi, signal: AbortSignal): void {
  window.__STUDY__ = api;
  signal.addEventListener('abort', () => { delete window.__STUDY__; }, { once: true });
  if (!new URLSearchParams(location.search).has('debug')) return;
  const panel = document.createElement('details'); panel.className = 'debug-panel';
  panel.innerHTML = '<summary>Galaxy · 调试</summary><label>进度 <input data-progress type="range" min="0" max="1" step="0.001" value="0"></label><label><input data-freeze type="checkbox">固定环境时间 t = 0</label><label>画质 <select><option value="balanced">平衡</option><option value="economy">节能</option></select></label><button type="button" data-fail>模拟画布失败</button><button type="button" data-read>读取状态</button><output></output>';
  document.body.append(panel);
  const output = panel.querySelector('output')!;
  const read = () => { output.textContent = JSON.stringify(api.snapshot(), null, 2); };
  const tuning = api.starfield;
  if (tuning) {
    const fieldset = document.createElement('fieldset'); fieldset.className = 'starfield-tuning';
    const legend = document.createElement('legend'); legend.textContent = 'Galaxy 星点与星流'; fieldset.append(legend);
    const cleanups: (() => void)[] = [];
    for (const control of tuning.controls) {
      const label = document.createElement('label'), caption = document.createElement('span'); caption.textContent = control.label;
      const input = document.createElement('input'); input.type = 'range'; input.min = String(control.min); input.max = String(control.max); input.step = String(control.step); input.setAttribute('aria-label', control.label);
      const value = document.createElement('output'); value.className = 'tuning-value';
      const sync = () => { const current = tuning.snapshot()[control.key]; input.value = String(current); value.textContent = current.toFixed(Math.min(4, (String(control.step).split('.')[1] ?? '').length)); };
      cleanups.push(tuning.subscribe(sync)); sync();
      input.addEventListener('input', () => { tuning.update({ [control.key]: Number(input.value) }); read(); }, { signal });
      label.append(caption, value, input); fieldset.append(label);
    }
    const reset = document.createElement('button'); reset.type = 'button'; reset.textContent = '恢复默认';
    reset.addEventListener('click', () => { tuning.reset(); read(); }, { signal }); fieldset.append(reset);
    const status = document.createElement('p'); status.className = 'tuning-status';
    const syncStatus = () => { const s = tuning.status(); status.textContent = s.message + (s.canvasSize ? ` · 画面 ${s.canvasSize.join('×')}` : ''); };
    cleanups.push(tuning.subscribeStatus(syncStatus)); syncStatus(); fieldset.append(status);
    panel.insertBefore(fieldset, output);
    signal.addEventListener('abort', () => { for (const cleanup of cleanups) cleanup(); }, { once: true });
  }
  panel.querySelector<HTMLInputElement>('[data-progress]')!.addEventListener('input', (event) => { api.seek(Number((event.target as HTMLInputElement).value)); read(); }, { signal });
  panel.querySelector<HTMLInputElement>('[data-freeze]')!.addEventListener('change', (event) => { api.freezeTime((event.target as HTMLInputElement).checked ? 0 : undefined); read(); }, { signal });
  panel.querySelector('select')!.addEventListener('change', (event) => { api.quality((event.target as HTMLSelectElement).value as Quality); read(); }, { signal });
  panel.querySelector('[data-fail]')!.addEventListener('click', api.fail, { signal });
  panel.querySelector('[data-read]')!.addEventListener('click', read, { signal });
  signal.addEventListener('abort', () => panel.remove(), { once: true }); read();
}
