import { test, expect, type Page } from '@playwright/test';

async function sample(page: Page, time: number, q = .5) {
  return page.evaluate(async ({ time, q }) => {
    const api = window.__STUDY__!;
    const before = (api.snapshot().renderer as { draws: number }).draws;
    api.freezeTime(time);
    api.seek(q);
    await new Promise<void>((resolve) => {
      function wait() {
        if ((api.snapshot().renderer as { draws: number }).draws > before) resolve();
        else requestAnimationFrame(wait);
      }
      requestAnimationFrame(wait);
    });
    const canvas = document.createElement('canvas');
    canvas.width = 80; canvas.height = 50;
    const context = canvas.getContext('2d')!;
    context.drawImage(document.querySelector<HTMLCanvasElement>('#canvas-host canvas')!, 0, 0, 80, 50);
    return [...context.getImageData(0, 0, 80, 50).data];
  }, { time, q });
}
const delta = (a: number[], b: number[]) => a.reduce((sum, value, i) => sum + (i % 4 === 3 ? 0 : Math.abs(value - b[i]!)), 0) / (80 * 50 * 3);

test('slow disk motion evolves over thirty seconds and reproduces at fixed time', async ({ page }) => {
  await page.goto('./');
  await page.waitForFunction(() => ((window.__STUDY__?.snapshot().renderer as { draws?: number } | undefined)?.draws ?? 0) > 2);
  await expect(page.locator('#canvas-host')).toHaveCSS('visibility', 'visible');
  const start = await sample(page, 0);
  const evolved = await sample(page, 30);
  expect(delta(start, evolved)).toBeGreaterThan(2);
  expect(delta(start, await sample(page, 0))).toBeLessThan(.1);
  expect(delta(evolved, await sample(page, 30, 1))).toBeLessThan(.1);
});

test('steady painting stays on GPU without Canvas 2D copies', async ({ page }) => {
  await page.goto('./');
  await page.waitForFunction(() => ((window.__STUDY__?.snapshot().renderer as { draws?: number } | undefined)?.draws ?? 0) > 2);
  await expect(page.locator('#canvas-host')).toHaveCSS('visibility', 'visible');
  await sample(page, 2);
  const imageCalls = await page.evaluate(async () => {
    const proto = CanvasRenderingContext2D.prototype;
    const original = proto.drawImage;
    let calls = 0;
    proto.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
      calls++;
      return Reflect.apply(original, this, args);
    } as typeof original;
    const before = (window.__STUDY__!.snapshot().renderer as { draws: number }).draws;
    window.__STUDY__!.freezeTime(3);
    await new Promise<void>((resolve) => {
      function wait() {
        if ((window.__STUDY__!.snapshot().renderer as { draws: number }).draws > before) resolve();
        else requestAnimationFrame(wait);
      }
      requestAnimationFrame(wait);
    });
    proto.drawImage = original;
    return calls;
  });
  expect(imageCalls).toBe(0);
});

test('initial backing size obeys the configured DPR on a retina display', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
  const page = await context.newPage();
  await page.goto(baseURL!);
  await page.waitForFunction(() => ((window.__STUDY__?.snapshot().renderer as { draws?: number } | undefined)?.draws ?? 0) > 2);
  const result = await page.evaluate(() => {
    const viewport = window.__STUDY__!.snapshot().viewport as { width: number; height: number; density: number };
    const canvas = document.querySelector<HTMLCanvasElement>('#canvas-host canvas')!;
    return { actual: [canvas.width, canvas.height], expected: [Math.floor(viewport.width * viewport.density), Math.floor(viewport.height * viewport.density)] };
  });
  expect(result.actual).toEqual(result.expected);
  await context.close();
});

test('clouds evolve locally with rotation disabled while the far background stays fixed', async ({ page }) => {
  await page.goto('./');
  await page.waitForFunction(() => ((window.__STUDY__?.snapshot().renderer as { draws?: number } | undefined)?.draws ?? 0) > 2);
  // Temporarily inset the disk so a far-background corner remains available
  // for sampling even though the default composition now covers the viewport.
  await page.evaluate(() => window.__STUDY__!.starfield!.update({ rotationSpeed: 0, starBrightness: 0, galaxyScale: .65 }));
  const initial = await sample(page, 0);
  const changed = await sample(page, 120);
  expect(delta(initial, changed)).toBeGreaterThan(.1);
  // This corner lies outside the inclined disk. Distant haze has no rotating or evolving coordinates.
  expect(changed.slice(0, 4)).toEqual(initial.slice(0, 4));
  expect(delta(initial, await sample(page, 0))).toBeLessThan(.1);
});
