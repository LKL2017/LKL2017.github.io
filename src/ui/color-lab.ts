import { STARFIELD_DEFAULTS, type starfieldTuning, type StarfieldSettings } from '../scenes/starfield/settings.ts';
import { RIBBON_PALETTES } from '../scenes/starfield/palettes.ts';

const colorKeys = ['coreTint', 'coreTintAmount', 'ribbonPalette', 'ribbonWidth', 'ribbonSpeed'] as const;
const amounts = ['coreTintAmount', 'ribbonWidth', 'ribbonSpeed'] as const;
export function installColorLab(tuning: typeof starfieldTuning, signal: AbortSignal, replay: () => void): void {
  const params = new URLSearchParams(location.search);
  const initial: Partial<StarfieldSettings> = {};
  const color = params.get('coreTint');
  if (color) initial.coreTint = color;
  const palette = params.get('ribbonPalette');
  if (palette) initial.ribbonPalette = palette as StarfieldSettings['ribbonPalette'];
  else if (color && /^#[0-9a-f]{6}$/i.test(color)) initial.ribbonPalette = 'solid';
  for (const key of amounts) {
    const value = params.get(key);
    if (value !== null && value.trim() !== '') initial[key] = Number(value);
  }
  tuning.update(initial);
  const toggle = document.createElement('button');
  toggle.type = 'button'; toggle.id = 'color-lab-toggle';
  toggle.setAttribute('aria-label', '配色调试'); toggle.title = '配色调试';
  toggle.setAttribute('aria-controls', 'color-lab'); toggle.setAttribute('aria-expanded', 'false');
  toggle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1.6-3.2l-.3-.4a1.5 1.5 0 0 1 1.2-2.4H18a3 3 0 0 0 3-3 9 9 0 0 0-9-9Z"/><circle cx="7.5" cy="10" r=".7"/><circle cx="11" cy="6.5" r=".7"/><circle cx="16" cy="8" r=".7"/></svg>';
  document.querySelector('.controls')!.append(toggle);
  const panel = document.createElement('aside');
  panel.id = 'color-lab'; panel.className = 'color-lab'; panel.hidden = true;
  panel.setAttribute('aria-label', '旋臂配色调试');
  panel.innerHTML = `
    <header><div><p class="color-lab-kicker">GALAXY / RIBBON STUDY</p><h2>旋臂彩带</h2></div><button type="button" data-close aria-label="收起配色调试">×</button></header>
    <p class="color-lab-note">色段随星流向外移动。只染亮芯，银心与细星尘保留原色。</p>
    <div class="color-lab-presets" aria-label="配色方向">${Object.entries(RIBBON_PALETTES).map(([id, value]) => `<button type="button" data-palette="${id}">${value.label}</button>`).join('')}<button type="button" data-palette="solid">单色对照</button></div>
    <div class="color-lab-swatches" aria-label="当前色带"></div>
    <div data-solid class="color-lab-color" hidden><label>颜色<input type="color" data-color aria-label="亮芯颜色"></label><input type="text" data-hex aria-label="亮芯色值" maxlength="7" spellcheck="false"></div>
    <label class="color-lab-strength">亮芯染色强度<output data-value="coreTintAmount"></output><input type="range" min="0" max="1" step=".01" data-amount="coreTintAmount" aria-label="亮芯染色强度"></label>
    <div class="color-lab-motion"><label class="color-lab-strength">色段宽度<output data-value="ribbonWidth"></output><input type="range" min=".5" max="2" step=".05" data-amount="ribbonWidth" aria-label="色段宽度"></label><label class="color-lab-strength">颜色流速<output data-value="ribbonSpeed"></output><input type="range" min="0" max="3" step=".05" data-amount="ribbonSpeed" aria-label="颜色流动速度"></label></div>
    <p class="color-lab-hint">1× 随星流前进 · 0× 固定色段</p>
    <div class="color-lab-actions"><button type="button" data-replay>重播入场</button><button type="button" data-original>原版亮芯</button></div>
    <footer><button type="button" data-copy>复制配色链接</button><button type="button" data-reset>恢复默认</button></footer>
    <p class="color-lab-feedback" role="status" aria-live="polite"></p>`;
  document.body.append(panel);
  const feedback = panel.querySelector<HTMLElement>('[role="status"]')!;
  const writeUrl = () => {
    const url = new URL(location.href), settings = tuning.snapshot();
    for (const key of colorKeys) {
      if (key !== 'ribbonPalette' && settings[key] === STARFIELD_DEFAULTS[key]) url.searchParams.delete(key);
      else url.searchParams.set(key, String(settings[key]));
    }
    // Old two-layer links remain readable; dust color is no longer applied.
    url.searchParams.delete('dustTint'); url.searchParams.delete('dustTintAmount');
    if (panel.hidden) url.searchParams.delete('tint'); else url.searchParams.set('tint', '1');
    history.replaceState(history.state, '', url);
    return url.href;
  };
  const setOpen = (open: boolean) => {
    panel.hidden = !open; toggle.setAttribute('aria-expanded', String(open)); writeUrl();
  };
  toggle.addEventListener('click', () => setOpen(panel.hidden === true), { signal });
  panel.querySelector('[data-close]')!.addEventListener('click', () => { setOpen(false); toggle.focus(); }, { signal });
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); toggle.focus(); }
  }, { signal });
  const picker = panel.querySelector<HTMLInputElement>('[data-color]')!;
  const hex = panel.querySelector<HTMLInputElement>('[data-hex]')!;
  picker.addEventListener('input', () => tuning.update({ coreTint: picker.value }), { signal });
  hex.addEventListener('input', () => {
    const valid = /^#[0-9a-f]{6}$/i.test(hex.value);
    hex.setAttribute('aria-invalid', String(!valid));
    if (valid) tuning.update({ coreTint: hex.value });
  }, { signal });
  hex.addEventListener('blur', () => { hex.value = tuning.snapshot().coreTint; hex.removeAttribute('aria-invalid'); }, { signal });
  for (const key of amounts) {
    const input = panel.querySelector<HTMLInputElement>(`[data-amount="${key}"]`)!;
    input.addEventListener('input', () => tuning.update({ [key]: Number(input.value) }), { signal });
  }
  for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-palette]')) {
    button.addEventListener('click', () => tuning.update({
      ribbonPalette: button.dataset.palette as StarfieldSettings['ribbonPalette'],
      coreTintAmount: tuning.snapshot().coreTintAmount || STARFIELD_DEFAULTS.coreTintAmount,
    }), { signal });
  }
  panel.querySelector('[data-original]')!.addEventListener('click', () => tuning.update({ coreTintAmount: 0 }), { signal });
  panel.querySelector('[data-replay]')!.addEventListener('click', replay, { signal });
  panel.querySelector('[data-reset]')!.addEventListener('click', () => {
    tuning.update(Object.fromEntries(colorKeys.map(key => [key, STARFIELD_DEFAULTS[key]])));
    feedback.textContent = '已恢复蓝紫预览';
  }, { signal });
  panel.querySelector('[data-copy]')!.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(writeUrl()); feedback.textContent = '配色链接已复制'; }
    catch { feedback.textContent = '请复制地址栏链接，当前配色已保存在链接中'; }
  }, { signal });
  const sync = () => {
    const settings = tuning.snapshot();
    picker.value = settings.coreTint;
    if (document.activeElement !== hex) hex.value = settings.coreTint;
    panel.querySelector<HTMLElement>('[data-solid]')!.hidden = settings.ribbonPalette !== 'solid';
    for (const key of amounts) {
      panel.querySelector<HTMLInputElement>(`[data-amount="${key}"]`)!.value = String(settings[key]);
      panel.querySelector<HTMLOutputElement>(`[data-value="${key}"]`)!.value = key === 'coreTintAmount' ? `${Math.round(settings[key] * 100)}%` : `${settings[key].toFixed(2)}×`;
    }
    const swatches = settings.ribbonPalette === 'solid' ? [settings.coreTint] : RIBBON_PALETTES[settings.ribbonPalette].colors;
    panel.querySelector<HTMLElement>('.color-lab-swatches')!.style.background = `linear-gradient(90deg, ${[...swatches, swatches[0]].join(',')})`;
    for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-palette]')) button.setAttribute('aria-pressed', String(settings.ribbonPalette === button.dataset.palette));
    panel.querySelector('[data-original]')!.setAttribute('aria-pressed', String(settings.coreTintAmount === 0));
    panel.querySelectorAll<HTMLInputElement>('[data-amount="ribbonWidth"], [data-amount="ribbonSpeed"]').forEach(input => { input.disabled = settings.ribbonPalette === 'solid'; });
    feedback.textContent = ''; writeUrl();
  };
  const stop = tuning.subscribe(sync);
  setOpen(params.get('tint') === '1'); sync();
  signal.addEventListener('abort', () => { stop(); panel.remove(); toggle.remove(); }, { once: true });
}
