import { test, expect, type Page } from '@playwright/test';

async function rendered(page: Page, action: () => Promise<unknown>) {
  const before = await page.evaluate(() => (window.__STUDY__!.snapshot().renderer as { draws: number }).draws);
  await action();
  // Let the UI input and the authoritative ticker reach presentation before
  // sampling pixels; an earlier pending invalidation can also advance draws.
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect.poll(() => page.evaluate(() => (window.__STUDY__!.snapshot().renderer as { draws: number }).draws)).toBeGreaterThan(before);
}
async function colors(page: Page) {
  return page.locator('#canvas-host canvas').evaluate(element => {
    const canvas = element as HTMLCanvasElement, readback = document.createElement('canvas');
    readback.width = canvas.width; readback.height = canvas.height;
    const ctx = readback.getContext('2d')!; ctx.drawImage(canvas, 0, 0);
    const { width, height } = canvas, data = ctx.getImageData(0,0,width,height).data;
    const arms = [0,0,0], center: number[] = [];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (Math.hypot((x-width*.5)/width, (y-height*.5)/height) > .22) {
        for (let c = 0; c < 3; c++) arms[c]! += data[i+c]!;
      }
      if (Math.abs(x-width*.5)<8 && Math.abs(y-height*.51)<8) center.push(data[i]!,data[i+1]!,data[i+2]!);
    }
    return { arms, center };
  });
}

test('core palettes repaint a paused frame, keep the nucleus and reproduce from a shared link', async ({ page, context }) => {
  await page.goto('?mode=solo&scene=starfield&tint=1');
  await expect(page.getByRole('complementary', { name: '旋臂配色调试' })).toBeVisible();
  await page.waitForFunction(() => ((window.__STUDY__?.snapshot().renderer as { draws?: number } | undefined)?.draws ?? 0) > 2);
  await page.getByRole('button', { name: '暂停动态', exact: true }).click();
  await rendered(page, () => page.evaluate(() => window.__STUDY__!.freezeTime(4)));
  await rendered(page, () => page.getByRole('button', { name: '原版亮芯', exact: true }).click());
  const baseline = await colors(page);
  const viewport = await page.evaluate(() => window.__STUDY__!.snapshot().viewport);
  await page.getByRole('button', { name: '单色对照', exact: true }).click();
  await page.getByRole('textbox', { name: '亮芯色值' }).fill('#ff0000');
  const strength = page.getByRole('slider', { name: '亮芯染色强度', exact: true });
  await strength.focus(); await strength.press('End');
  await expect.poll(async () => (await colors(page)).arms[0]!).toBeGreaterThan(baseline.arms[0]!);
  const red = await colors(page);
  expect(red.arms[2]!).toBeLessThan(baseline.arms[2]!);
  expect(red.center).toEqual(baseline.center);
  const seen: number[][] = [];
  for (const label of ['蓝紫星河','青绿流光','紫粉星潮']) {
    await rendered(page, () => page.getByRole('button', { name: label, exact: true }).click());
    await expect.poll(async () => (await colors(page)).arms).not.toEqual(red.arms);
    const next = await colors(page); seen.push(next.arms);
    expect(next.center).toEqual(baseline.center);
  }
  expect(new Set(seen.map(value=>value.join(','))).size).toBe(3);
  await page.getByRole('button', { name: '蓝紫星河', exact: true }).click();
  expect(new URL(page.url()).searchParams.get('ribbonPalette')).toBe('blue-violet');
  const width = page.getByRole('slider', { name: '色段宽度', exact: true });
  await width.focus(); await rendered(page, () => width.press('End'));
  const speed = page.getByRole('slider', { name: '颜色流动速度', exact: true });
  const beforeSpeed = await colors(page);
  await speed.focus(); await rendered(page, () => speed.press('End'));
  expect(await colors(page)).toEqual(beforeSpeed);
  expect(await page.evaluate(() => window.__STUDY__!.snapshot().viewport)).toEqual(viewport);
  await page.getByRole('button', { name: '重播入场', exact: true }).click();
  await rendered(page, () => page.evaluate(() => window.__STUDY__!.freezeTime(4)));
  const sharedPose = await colors(page);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: '复制配色链接', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '配色链接已复制' })).toBeVisible();
  const shared = await page.evaluate(() => navigator.clipboard.readText());
  expect(shared).toBe(page.url());
  const linked = await context.newPage();
  await linked.goto(shared);
  await expect(linked.getByRole('button', { name: '蓝紫星河', exact: true })).toHaveAttribute('aria-pressed','true');
  await expect(linked.getByRole('slider', { name: '色段宽度', exact: true })).toHaveValue('2');
  await linked.waitForFunction(() => ((window.__STUDY__?.snapshot().renderer as { draws?: number } | undefined)?.draws ?? 0) > 2);
  await rendered(linked, () => linked.evaluate(() => window.__STUDY__!.freezeTime(4)));
  await expect.poll(() => colors(linked)).toEqual(sharedPose);
  await linked.close();
  await rendered(page, () => page.getByRole('button', { name: '原版亮芯', exact: true }).click());
  const uncolored = await colors(page); expect(uncolored.center).toEqual(baseline.center);
  await page.getByRole('button', { name: '恢复默认', exact: true }).click();
  await page.screenshot({ path: 'docs/evidence/starfield/color-lab-desktop.png', scale: 'css' });
});

test('mobile reduced motion starts complete and supports controls, invalid colors and collapse', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    await page.goto(new URL('?mode=solo&scene=starfield&tint=1', baseURL!).href);
    const panel = page.getByRole('complementary', { name: '旋臂配色调试' });
    await expect(panel).toBeVisible();
    await page.waitForFunction(() => ((window.__STUDY__?.snapshot().renderer as { draws?: number } | undefined)?.draws ?? 0) > 0);
    const slider = page.getByRole('slider', { name: '亮芯染色强度', exact: true });
    await slider.focus(); await rendered(page, () => slider.press('End'));
    await expect(slider).toHaveValue('1');
    expect((await page.evaluate(() => window.__STUDY__!.snapshot())).paused).toBe(true);
    await page.getByRole('button', { name: '单色对照', exact: true }).click();
    const hex = page.getByRole('textbox', { name: '亮芯色值' });
    await hex.fill('#zzzzzz'); await expect(hex).toHaveAttribute('aria-invalid', 'true');
    await slider.focus(); await expect(hex).toHaveValue('#84a9ff');
    await hex.fill('#5599ff');
    await page.getByRole('button', { name: '青绿流光', exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await panel.boundingBox())!.height).toBeLessThanOrEqual(844 * .56 + 1);
    await page.screenshot({ path: 'docs/evidence/starfield/color-lab-mobile.png', scale: 'css' });
    await slider.focus(); await slider.press('Escape'); await expect(panel).toBeHidden();
    await expect(page.getByRole('button', { name: '配色调试', exact: true })).toBeFocused();
    await page.getByRole('button', { name: '配色调试', exact: true }).click();
    await expect(page.getByRole('button', { name: '青绿流光', exact: true })).toHaveAttribute('aria-pressed','true');
    await page.getByRole('button', { name: '恢复默认', exact: true }).click();
    await expect(slider).toHaveValue('0.8');
    await expect(page.getByRole('button', { name: '蓝紫星河', exact: true })).toHaveAttribute('aria-pressed','true');
    await expect(page.getByRole('slider', { name: '颜色流动速度', exact: true })).toHaveValue('1');
    await page.getByRole('button', { name: '重播入场', exact: true }).click();
    expect((await page.evaluate(() => window.__STUDY__!.snapshot())).paused).toBe(true);
  } finally { await context.close(); }
});
