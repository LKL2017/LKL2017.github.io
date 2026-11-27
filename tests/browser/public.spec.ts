import { expect, test, type Page } from '@playwright/test';
import { GESTURE_QUIET_MS } from '../../src/story/gesture-gate.ts';

test.skip(process.env.E2E_PRODUCTION !== '1', 'Requires the public build');

async function showScene(page: Page, name: string) {
  await expect(page.getByRole('region', { name, exact: true })).toBeVisible();
  await expect(page.locator('#canvas-host canvas')).toBeVisible();
}

test('@production the desktop stage has no controls or URL state and refresh restarts the story', async ({ page, baseURL }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.url());
  });
  await page.goto('./?debug=1&tint=1#solo=deer-stargazing');
  await showScene(page, '星空');
  await expect(page).toHaveURL(baseURL!);
  await expect(page.locator('.controls, .debug-panel, #color-lab, #color-lab-toggle')).toHaveCount(0);
  expect(await page.evaluate(() => '__STUDY__' in window)).toBe(false);
  await page.keyboard.press('Alt+P');
  await expect(page.locator('#opening-sky')).toHaveAttribute('data-paused', '');
  await page.keyboard.press('Alt+P');
  await expect(page.locator('#opening-sky')).not.toHaveAttribute('data-paused', '');

  await page.mouse.wheel(0, 120);
  await showScene(page, '银河');
  await expect(page.locator('#opening-sky')).toBeHidden();
  await expect(page).toHaveURL(baseURL!);
  await page.reload();
  await showScene(page, '星空');
  await expect(page.locator('#opening-sky')).toBeVisible();
  await expect(page).toHaveURL(baseURL!);
  expect(errors).toEqual([]);
});

test.describe('@production touch and reduced motion', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

  test('all nine scenes stay on the clean Pages path', async ({ page, baseURL }) => {
    await page.goto('./#scene=deep-sea-of-time');
    await showScene(page, '星空');
    await expect(page).toHaveURL(baseURL!);
    await expect(page.locator('#opening-sky')).toHaveAttribute('data-paused', '');
    const touch = await page.context().newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 590 }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y: 420 }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await showScene(page, '银河');
    for (const scene of ['几粒星辰的蝴蝶', '噬星的幻灭', '日全食', '太阳', '给太阳撑一把雨伞', '时间的深海', '如小鹿一样看星辰']) {
      await page.waitForTimeout(GESTURE_QUIET_MS);
      await page.keyboard.press('PageDown');
      await showScene(page, scene);
      await expect(page).toHaveURL(baseURL!);
    }
    await page.waitForTimeout(GESTURE_QUIET_MS);
    await page.keyboard.press('PageUp');
    await showScene(page, '时间的深海');
    await expect(page.locator('.controls')).toHaveCount(0);
    await expect(page).toHaveURL(baseURL!);
  });
});
