import { test, expect, type Page } from '@playwright/test';

const ready = async (page: Page) => {
  await expect(page.locator('body')).toHaveAttribute('data-engine', 'ready');
  await expect(page.locator('#canvas-host')).toHaveCSS('visibility', 'visible');
};
async function seek(page: Page, progress: number) {
  const previous = await page.evaluate((q) => {
    const api = window.__STUDY__!;
    const before = (api.snapshot().renderer as { draws: number }).draws;
    api.seek(q);
    return before;
  }, progress);
  await expect.poll(async () => Number((await page.evaluate(() => window.__STUDY__!.snapshot())).progress)).toBeCloseTo(progress, 2);
  await expect.poll(async () => ((await page.evaluate(() => window.__STUDY__!.snapshot())).renderer as { draws: number }).draws).toBeGreaterThan(previous);
}
async function signature(page: Page): Promise<number[]> {
  return page.locator('#canvas-host canvas').evaluate((canvas) => {
    const c = canvas as HTMLCanvasElement;
    const readback = document.createElement('canvas');
    // Area samples retain small star cores that a sparse point grid can miss.
    readback.width = 80; readback.height = 50;
    const ctx = readback.getContext('2d')!; ctx.drawImage(c, 0, 0, 80, 50);
    return [...ctx.getImageData(0, 0, 80, 50).data].filter((_, i) => i % 4 !== 3);
  });
}
const difference = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]!), 0) / a.length;

test('@production procedural artwork, no visible text, local WebGL and independent viewing', async ({ page }) => {
  const errors: string[] = [];
  const missing: string[] = [];
  const requests: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('response', (response) => { if (response.status() >= 400) missing.push(response.url()); });
  page.on('request', (request) => requests.push(request.url()));
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    const target = window as unknown as { __contexts: string[] };
    target.__contexts = [];
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { configurable: true, value: function (kind: string, ...args: unknown[]) {
      target.__contexts.push(kind);
      return Reflect.apply(original, this, [kind, ...args]);
    } });
  });
  await page.goto('./');
  await ready(page);
  await expect(page.locator('h1')).toHaveText('星空');
  await expect(page.locator('h1')).toHaveCSS('width', '1px');
  expect(await page.locator('.controls').innerText()).toBe('');
  expect(await page.locator('img, .introduction, main footer').count()).toBe(0);
  await expect(page.locator('#opening-sky')).toBeVisible();
  expect(requests.some((url) => /\.(webp|jpe?g|png)(?:$|\?)/.test(url))).toBe(false);
  if (process.env.E2E_PRODUCTION) {
    expect(await page.evaluate(() => '__STUDY__' in window)).toBe(false);
    await expect(page.locator('.debug-panel, #color-lab, #color-lab-toggle')).toHaveCount(0);
  }
  await page.getByRole('link', { name: '独立观看', exact: true }).click();
  await ready(page);
  await expect(page.locator('body')).toHaveAttribute('data-presentation', 'solo');
  await expect(page).toHaveURL(/#solo=starfield$/);
  if (process.env.E2E_PRODUCTION) expect(new URL(page.url()).search).toBe('');
  await page.getByRole('link', { name: '回到故事' }).click();
  await ready(page);
  await expect(page).toHaveURL(/#scene=starfield/);
  await page.goBack();
  await ready(page);
  await expect(page.locator('body')).toHaveAttribute('data-presentation', 'solo');
  if (process.env.E2E_PRODUCTION) {
    await page.goto('./?mode=solo&scene=stardust-butterfly&debug=1&tint=1&coreTint=%23ff0000&butterfly=glow');
    await ready(page);
    await expect(page.locator('body')).toHaveAttribute('data-presentation', 'step');
    await expect(page.locator('#story')).toHaveAttribute('aria-label', '星空');
    await expect(page.locator('.debug-panel, #color-lab, #color-lab-toggle')).toHaveCount(0);
    expect(await page.evaluate(() => '__STUDY__' in window)).toBe(false);
    expect(requests.some(url => /\/assets\/(debug|color-lab)-/.test(url))).toBe(false);
  }
  expect(errors).toEqual([]);
  expect(missing).toEqual([]);
  expect(requests.filter((url) => /^https?:/.test(url) && !url.startsWith('http://127.0.0.1'))).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { __contexts: string[] }).__contexts.some((kind) => kind === 'webgl2'))).toBe(true);
});
test('the starfield holds its sampled pose while its lighting and stars evolve', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  await page.evaluate(() => window.__STUDY__!.freezeTime(0));
  const middleProgress = await page.evaluate(() => {
    const segments = window.__STUDY__!.snapshot().segments as { id: string; kind: string; start: number; end: number }[];
    const first = segments.find(s => s.kind === 'scene' && s.id === 'starfield')!;
    return (first.start + first.end) / 2;
  });
  await seek(page, middleProgress);
  const middle = await signature(page);
  await page.evaluate(() => window.__STUDY__!.freezeTime(18));
  await seek(page, middleProgress);
  expect(difference(middle, await signature(page))).toBeGreaterThan(.2);
  await page.evaluate(() => window.__STUDY__!.freezeTime(0));
  await seek(page, middleProgress);
  await expect.poll(async () => difference(middle, await signature(page))).toBeLessThan(.5);
  await seek(page, middleProgress * 1.98);
  expect(difference(middle, await signature(page))).toBeGreaterThan(.2);
  await seek(page, middleProgress);
  expect(difference(middle, await signature(page))).toBeLessThan(2);
  await seek(page, 0);
  const opening = await signature(page);
  await page.evaluate(() => window.__STUDY__!.freezeTime(18));
  await seek(page, 0);
  expect(opening.every(value => value === 0)).toBe(true);
  expect(await signature(page)).toEqual(opening);
  await expect(page.locator('#opening-sky')).toBeVisible();
  const snapshot = await page.evaluate(() => window.__STUDY__!.snapshot());
  const stats = snapshot.renderer as { surfaces: number; backingPixels: number; pixelBudget: number; imagePixels: number; generatedPixels: number };
  expect(stats.surfaces).toBeLessThanOrEqual(12);
  expect(stats.imagePixels).toBe(0);
  expect(stats.generatedPixels).toBe(0);
  expect(stats.backingPixels).toBeLessThanOrEqual(stats.pixelBudget);
  expect(snapshot.resources).toEqual([{ id: 'starfield', status: 'ready' }, { id: 'galaxy', status: 'ready' }]);
  await page.mouse.move(1100, 400);
  await page.mouse.wheel(0, 45);
  await expect(page.locator('#opening-sky')).toHaveAttribute('data-cue', 'away');
  await expect(page).toHaveURL(/#scene=galaxy$/);
  await expect(page.locator('#story')).toHaveAttribute('aria-label', '银河');
  await expect.poll(async () => (await page.evaluate(() => window.__STUDY__!.snapshot())).resources)
    .toEqual([{ id: 'galaxy', status: 'ready' }, { id: 'stardust-butterfly', status: 'ready' }]);
  await expect(page.locator('#next-scene')).toHaveAttribute('href', '#scene=stardust-butterfly');
});
test('autonomous solo animation, replay, environment pause and hidden clock', async ({ page }) => {
  await page.goto('#solo=starfield');
  await ready(page);
  await expect(page.locator('#solo-play')).toBeHidden();
  const initialTime = Number((await page.evaluate(() => window.__STUDY__!.snapshot())).ambientTime);
  await expect.poll(async () => Number((await page.evaluate(() => window.__STUDY__!.snapshot())).ambientTime)).toBeGreaterThan(initialTime + .1);
  expect(Number((await page.evaluate(() => window.__STUDY__!.snapshot())).q)).toBeCloseTo(.84);
  await page.getByRole('button', { name: '重播', exact: true }).click();
  expect(Number((await page.evaluate(() => window.__STUDY__!.snapshot())).ambientTime)).toBeLessThan(.2);
  await page.getByRole('button', { name: '暂停动态', exact: true }).click();
  const t = (await page.evaluate(() => window.__STUDY__!.snapshot())).ambientTime;
  await page.waitForTimeout(150);
  expect((await page.evaluate(() => window.__STUDY__!.snapshot())).ambientTime).toEqual(t);
  await page.getByRole('button', { name: '继续动态', exact: true }).click();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const hiddenTime = (await page.evaluate(() => window.__STUDY__!.snapshot())).ambientTime;
  await page.waitForTimeout(150);
  expect((await page.evaluate(() => window.__STUDY__!.snapshot())).ambientTime).toEqual(hiddenTime);
  await page.evaluate(() => { Reflect.deleteProperty(document, 'hidden'); document.dispatchEvent(new Event('visibilitychange')); });
  await expect.poll(async () => Number((await page.evaluate(() => window.__STUDY__!.snapshot())).ambientTime)).toBeGreaterThan(Number(hiddenTime));
});
test('mobile swipe steps once, preserving the checkpoint through resize and orientation changes', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto(baseURL!);
  await ready(page);
  const settledSurfaces = ((await page.evaluate(() => window.__STUDY__!.snapshot())).renderer as { surfaces: number }).surfaces;
  const session = await context.newCDPSession(page);
  await session.send('Input.synthesizeScrollGesture', { x: 250, y: 600, yDistance: -450, speed: 900, gestureSourceType: 'touch' });
  await expect(page.locator('#opening-sky')).toHaveAttribute('data-cue', 'away');
  await expect(page).toHaveURL(/#scene=galaxy$/);
  for (const size of [{ width: 360, height: 780 }, { width: 844, height: 390 }]) {
    const before = Number((await page.evaluate(() => window.__STUDY__!.snapshot())).progress);
    await page.setViewportSize(size);
    await expect.poll(async () => (await page.locator('#canvas-host canvas').boundingBox())?.width).toBe(size.width);
    expect(Number((await page.evaluate(() => window.__STUDY__!.snapshot())).progress)).toBe(before);
    await expect.poll(async () => ((await page.evaluate(() => window.__STUDY__!.snapshot())).viewport as { width: number }).width).toBe(size.width);
    await expect.poll(async () => ((await page.evaluate(() => window.__STUDY__!.snapshot())).renderer as { surfaces: number }).surfaces).toBe(settledSurfaces);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const stats = (await page.evaluate(() => window.__STUDY__!.snapshot())).renderer as { backingPixels: number; pixelBudget: number };
    expect(stats.backingPixels).toBeLessThanOrEqual(stats.pixelBudget);
  }
  await page.waitForTimeout(250);
  await session.send('Input.synthesizeScrollGesture', { x: 250, y: 120, yDistance: 160, speed: 480, gestureSourceType: 'touch' });
  await expect(page).toHaveURL(/#scene=starfield$/);
  await expect(page.locator('#opening-sky')).toHaveAttribute('data-cue', 'return');
  await context.close();
});
test('keyboard and chapter links share the step lock, while history and debug seek can relocate', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  await page.mouse.move(720, 450);
  await page.mouse.wheel(0, 7);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Control+ArrowDown');
  await page.locator('#next-scene').focus();
  await page.keyboard.press('ArrowDown');
  expect(await page.evaluate(() => window.__STUDY__!.snapshot().progress)).toBe(0);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#scene=galaxy$/);
  await page.reload();
  await ready(page);
  expect(await page.evaluate(() => window.__STUDY__!.snapshot().selected)).toBe('galaxy');

  await page.evaluate(() => { location.hash = 'scene=stardust-butterfly'; });
  await page.waitForFunction(() => {
    const { progress, segments } = window.__STUDY__!.snapshot();
    const edge = (segments as { id: string; kind: string; start: number; end: number }[])
      .find(segment => segment.id === 'stardust-butterfly' && segment.kind === 'transition')!;
    return Number(progress) > edge.start && Number(progress) < edge.end;
  });
  await seek(page, 0);
  await expect(page.locator('#opening-sky')).toHaveAttribute('data-cue', 'return');
  await page.evaluate(() => { location.hash = 'scene=deer-stargazing'; });
  await expect(page.locator('#story')).toHaveAttribute('aria-label', '如小鹿一样看星辰');
  const last = await page.evaluate(() => window.__STUDY__!.snapshot().progress);
  await page.waitForTimeout(250);
  await page.keyboard.press('Space');
  await page.mouse.wheel(0, 100);
  await expect.poll(() => page.evaluate(() => window.__STUDY__!.snapshot().progress)).toBe(last);
  await expect(page.locator('#next-scene')).toBeHidden();
});
test('@production reduced motion pauses the artwork and no JavaScript keeps accessible context', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(baseURL!);
  await ready(page);
  await expect(page.locator('body')).toHaveAttribute('data-presentation', 'step');
  await expect(page.locator('#ambient-toggle')).toHaveAttribute('aria-label', '继续动态');
  await page.keyboard.press('PageDown');
  expect(new URL(page.url()).hash).toBe('#scene=galaxy');
  await context.close();
  const staticContext = await browser.newContext({ javaScriptEnabled: false });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(baseURL!);
  await expect(staticPage.locator('#scene-description')).toContainText('程序生成');
  await expect(staticPage.locator('canvas')).toHaveCount(0);
  await expect(staticPage.locator('.quiet-sky')).toBeVisible();
  await staticPage.getByRole('heading', { name: '如小鹿一样看星辰' }).scrollIntoViewIfNeeded();
  await expect(staticPage.getByRole('heading', { name: '如小鹿一样看星辰' })).toBeInViewport();
  expect(await staticPage.locator('img').count()).toBe(0);
  await staticContext.close();
});
test('failed scene module has an accessible recovery and can reload', async ({ page }) => {
  const path = '**/src/scenes/starfield/index.ts*';
  await page.route(path, (route) => route.abort());
  await page.goto('./#scene=starfield');
  await expect(page.locator('#retry')).toBeVisible();
  await expect(page.locator('#load-message')).toContainText('暂未载入');
  await page.unroute(path);
  await page.getByRole('button', { name: '重新载入' }).click();
  await ready(page);
});
test('canvas failure releases generated buffers and can recreate the artwork', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  await page.evaluate(() => window.__STUDY__!.fail());
  await expect(page.locator('body')).toHaveAttribute('data-presentation', 'fallback');
  await page.mouse.move(400, 400);
  await page.mouse.wheel(0, 520);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await page.getByRole('button', { name: '重新载入' }).click();
  await ready(page);
  await expect(page.locator('#opening-sky')).toBeVisible();
  await expect(page.locator('#canvas-host canvas')).toHaveCount(1);
});
test('initial WebGL failure can recover', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    let broken = true;
    window.addEventListener('allow-canvas', () => { broken = false; });
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { configurable: true, value: function (kind: string, ...args: unknown[]) {
      if ((kind === 'webgl' || kind === 'webgl2') && broken) throw new Error('Test: unavailable WebGL');
      return Reflect.apply(original, this, [kind, ...args]);
    } });
  });
  await page.goto('./');
  await expect(page.locator('body')).toHaveAttribute('data-presentation', 'fallback');
  await page.evaluate(() => window.dispatchEvent(new Event('allow-canvas')));
  await page.getByRole('button', { name: '重新载入' }).click();
  await ready(page);
});

test('WebGL crossfade keeps its midpoint bright and releases transition targets', async ({ page }) => {
  await page.goto('./'); await ready(page);
  const result = await page.evaluate(async () => {
    const rendererPath = '/src/engine/renderer.ts';
    const { Renderer } = await import(rendererPath);
    const pixiPath = performance.getEntriesByType('resource').map(entry => entry.name).find(name => name.includes('/pixi__js.js?'))!;
    const { Container, Graphics } = await import(pixiPath);
    const host = document.createElement('div'); document.body.append(host);
    const viewport = { width: 16, height: 16, density: 1, mobile: false, pixelBudget: 100000 };
    const failures: string[] = [];
    const renderer = await Renderer.create(host, viewport, (e: unknown) => failures.push(String(e)));
    const scene = (color: number) => {
      const view = new Container(); view.addChild(new Graphics().rect(0,0,16,16).fill(color));
      return { view, async prepare() {}, resize() {}, sample() {}, render() {}, reset() {}, dispose() { view.destroy({children:true}); } };
    };
    const a = scene(0xff0000), b = scene(0x0000ff);
    const frame = { q: .5, ambientTime: 0, deltaSeconds: 0, seed: 1, viewport, quality: 'balanced' as const, interaction: { x: 0, y: 0 } };
    const samples: number[][] = [];
    for (const e of [0,.5,1,.5]) {
      renderer.request({ layers: [{scene:a,frame,opacity:1-e},{scene:b,frame,opacity:e}] });
      await new Promise(resolve => setTimeout(resolve, 0));
      const sample = document.createElement('canvas'); sample.width = sample.height = 16;
      const ctx = sample.getContext('2d')!; ctx.drawImage(host.querySelector('canvas')!,0,0);
      samples.push([...ctx.getImageData(8,8,1,1).data]);
    }
    renderer.request({layers:[{scene:a,frame,opacity:1}]});
    await new Promise(resolve => setTimeout(resolve, 0));
    const surfaces = renderer.stats().surfaces;
    a.dispose(); b.dispose(); await renderer.dispose(); host.remove();
    return { samples, failures, surfaces };
  });
  expect(result.failures).toEqual([]);
  expect(result.samples[0]).toEqual([255,0,0,255]);
  expect(result.samples[2]).toEqual([0,0,255,255]);
  for (const index of [1,3]) {
    expect(result.samples[index]![0]).toBeGreaterThanOrEqual(127);
    expect(result.samples[index]![2]).toBeGreaterThanOrEqual(127);
  }
  expect(result.surfaces).toBe(1);
});
