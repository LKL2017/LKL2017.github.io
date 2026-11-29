import { expect, test } from '@playwright/test';
import { GESTURE_QUIET_MS } from '../../src/story/gesture-gate.ts';

test.skip(process.env.E2E_PRODUCTION === '1', 'Runs against the local development build');

test('story chrome preserves the 9-star rail, clickable cue, boundary feedback and icon-only finale loop with all text hidden', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await expect(page.locator('#canvas-host canvas')).toBeVisible();

  const rail = page.locator('.constellation-rail');
  await expect(rail).toBeVisible();
  await expect(rail.locator('.constellation-star')).toHaveCount(9);
  await expect(rail.locator('.constellation-star[data-scene="starfield"]')).toHaveAttribute('aria-current', 'step');

  // Floating caption and constellation star tooltips remain hidden while preserved in DOM
  const caption = page.locator('.scene-caption');
  await expect(caption).toBeHidden();
  await rail.locator('.constellation-star[data-scene="starfield"]').hover();
  await expect(rail.locator('.constellation-star[data-scene="starfield"] .constellation-tip')).toBeHidden();
  expect(await rail.innerText()).toBe('');

  // Boundary feedback when stepping backward at Act 1
  await page.keyboard.press('PageUp');
  await expect(rail).toHaveAttribute('data-boundary', 'start');

  // Clicking the opening cue advances from Act 1 to Act 2
  await page.locator('#opening-cue').click();
  await expect(page.getByRole('region', { name: '银河', exact: true })).toBeVisible();
  await expect(rail.locator('.constellation-star[data-scene="galaxy"]')).toHaveAttribute('aria-current', 'step');
  await expect(caption).toBeHidden();

  // Direct star click jumps to Act 5 and Act 9 without surfacing visible text
  await rail.locator('.constellation-star[data-scene="total-eclipse"]').click();
  await expect(page.getByRole('region', { name: '日全食', exact: true })).toBeVisible();
  await expect(caption).toBeHidden();

  await rail.locator('.constellation-star[data-scene="deer-stargazing"]').click();
  await expect(page.getByRole('region', { name: '如小鹿一样看星辰', exact: true })).toBeVisible();
  await expect(caption).toBeHidden();

  // Stepping past Act 9 triggers end boundary ripple and shows the icon-only finale return button
  await page.waitForTimeout(GESTURE_QUIET_MS);
  await page.keyboard.press('PageDown');
  await expect(rail).toHaveAttribute('data-boundary', 'end');
  const finale = page.locator('.finale-return');
  await expect(finale).toBeVisible();
  await expect(finale).toHaveClass(/is-shown/);
  await expect(finale.locator('span')).toBeHidden();
  expect(await finale.innerText()).toBe('');

  // Clicking the finale icon returns cleanly to Act 1
  await finale.click();
  await expect(page.getByRole('region', { name: '星空', exact: true })).toBeVisible();
  await expect(rail.locator('.constellation-star[data-scene="starfield"]')).toHaveAttribute('aria-current', 'step');
  await expect(finale).toBeHidden();

  expect(errors).toEqual([]);
});
