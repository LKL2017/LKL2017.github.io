import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';

interface Pose {
  star: { x: number; y: number; radius: number; time: number; top?: number };
  rain: number;
  open: number;
  canopyLight: number;
  water: number;
  retreat: number;
  starVisibility: number;
  guideVisibility: number;
  whale: { x: number; visibility: number; fluke: number };
  look: number;
  gaze: number;
  meteor: number;
  stars: number;
  horizon: number;
  land: number;
  silhouette: number;
}

interface Snapshot {
  q: number;
  paused: boolean;
  renderer: { draws: number; surfaces: number };
  scenes: Record<string, Pose>;
  segments: { kind: string; id: string; start: number; end: number }[];
}

const sea = 'deep-sea-of-time';
const deer = 'deer-stargazing';
const snapshot = async (page: Page) => (await page.evaluate(() => window.__STUDY__!.snapshot())) as unknown as Snapshot;
const ready = (page: Page) => expect(page.locator('#canvas-host')).toHaveCSS('visibility', 'visible');

async function seek(page: Page, kind: string, id: string, q: number, time = 4) {
  const state = await snapshot(page);
  const segment = state.segments.find(segment => segment.kind === kind && segment.id === id)!;
  await page.evaluate(({ progress, time }) => {
    const api = window.__STUDY__!;
    api.freezeTime(time);
    api.seek(progress);
  }, { progress: segment.start + (segment.end - segment.start) * q, time });
  await expect.poll(async () => (await snapshot(page)).renderer.draws).toBeGreaterThan(state.renderer.draws);
}

async function frameHash(page: Page) {
  const pixels = await page.locator('#canvas-host canvas').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  return createHash('sha256').update(pixels).digest('hex');
}

async function deepWaterPixels(page: Page) {
  return page.locator('#canvas-host canvas').evaluate((canvas: HTMLCanvasElement) => {
    const sample = document.createElement('canvas');
    sample.width = 20;
    sample.height = 20;
    const context = sample.getContext('2d')!;
    // Stay below the whale and left of the star and nearer school.
    context.drawImage(canvas, canvas.width * .04, canvas.height * .48,
      canvas.width * .23, canvas.height * .33, 0, 0, sample.width, sample.height);
    return Array.from(context.getImageData(0, 0, sample.width, sample.height).data);
  });
}

async function starCore(page: Page, x: number, y: number) {
  return page.locator('#canvas-host canvas').evaluate((canvas: HTMLCanvasElement, { x, y }) => {
    const sample = new OffscreenCanvas(5, 5).getContext('2d')!;
    const scale = canvas.width / canvas.clientWidth;
    sample.drawImage(canvas, 2 - Math.round(x * scale), 2 - Math.round(y * scale));
    const rgba = sample.getImageData(0, 0, 5, 5).data;
    return Math.max(...Array.from(rgba).filter((_, index) => index % 4 === 2));
  }, { x, y });
}

test('rain drains before the umbrella closes and the blue star rises from the sea and becomes the fawn’s guide star', async ({ page }) => {
  await page.goto('./#scene=sun-umbrella');
  await ready(page);
  await page.evaluate(() => window.__STUDY__!.quality('balanced'));
  await seek(page, 'scene', 'sun-umbrella', .999);
  const open = await frameHash(page);
  await seek(page, 'transition', sea, .00001);
  expect(await frameHash(page)).toBe(open);
  const originalStar = (await snapshot(page)).scenes[sea]!.star;

  await seek(page, 'transition', sea, .19);
  const draining = (await snapshot(page)).scenes[sea]!;
  expect(draining.rain).toBeLessThan(.2);
  expect(draining.open).toBe(1);

  await seek(page, 'transition', sea, .42);
  const folding = (await snapshot(page)).scenes[sea]!;
  expect(folding.rain).toBe(0);
  expect(folding.open).toBeLessThan(.03);
  expect(folding.water).toBe(0);

  await seek(page, 'scene', sea, .42);
  const underwater = (await snapshot(page)).scenes[sea]!;
  const image = await frameHash(page);
  const deepWater = await deepWaterPixels(page);
  expect(underwater.star).toEqual(originalStar);
  expect(underwater.canopyLight).toBe(0);
  expect(underwater.water).toBe(1);
  expect(underwater.whale.visibility).toBe(1);
  await seek(page, 'scene', sea, .42, 7);
  expect((await snapshot(page)).scenes[sea]!.whale.x).toBeLessThan(underwater.whale.x);
  expect((await snapshot(page)).scenes[sea]!.whale.fluke).not.toBe(underwater.whale.fluke);
  const laterWater = await deepWaterPixels(page);
  const lightChange = deepWater.reduce((sum, value, index) => sum + Math.abs(value - laterWater[index]!), 0);
  expect(lightChange / (deepWater.length * .75)).toBeGreaterThan(1);
  await seek(page, 'transition', deer, 0);
  const departureStart = (await snapshot(page)).scenes[sea]!;
  expect(departureStart.star).toEqual(originalStar);

  await seek(page, 'transition', deer, .33);
  const tide = (await snapshot(page)).scenes[sea]!;
  expect(tide.retreat).toBeGreaterThan(0);
  expect(tide.star.y).toBeLessThan(originalStar.y);
  expect(tide.starVisibility).toBe(1);

  await seek(page, 'transition', deer, .49);
  const beforeCenter = (await snapshot(page)).scenes[sea]!.star;
  expect(await starCore(page, beforeCenter.x, beforeCenter.y)).toBeGreaterThan(120);
  await seek(page, 'transition', deer, .51);
  const center = await snapshot(page);
  const movingStar = center.scenes[sea]!.star;
  expect(movingStar.x).toBeGreaterThan(beforeCenter.x);
  expect(movingStar.y).toBeLessThan(beforeCenter.y);
  expect(Math.hypot(movingStar.x - beforeCenter.x, movingStar.y - beforeCenter.y)).toBeLessThan(45);
  expect(await starCore(page, movingStar.x, movingStar.y)).toBeGreaterThan(120);
  expect(center.scenes[deer]!.stars).toBeGreaterThan(.6);
  expect(center.renderer.surfaces).toBe(1);
  const middle = await frameHash(page);

  await seek(page, 'transition', deer, .76);
  const night = (await snapshot(page)).scenes[deer]!;
  expect(night.horizon).toBeGreaterThan(0);
  expect(night.silhouette).toBe(0);
  const stars = await frameHash(page);
  await seek(page, 'transition', deer, .76, 7);
  expect(await frameHash(page)).not.toBe(stars);

  await seek(page, 'transition', deer, .95);
  const settled = (await snapshot(page)).scenes[sea]!;
  expect(settled.starVisibility).toBe(0);
  expect(settled.guideVisibility).toBe(1);
  expect(settled.star.x).toBeCloseTo(1440 * .70);
  expect(settled.star.y).toBeCloseTo(900 * .25);
  expect(await starCore(page, settled.star.x, settled.star.y)).toBeGreaterThan(120);
  // Compare the two owners at the handoff with the same ambient time.
  await seek(page, 'transition', deer, .9999999);
  const beforeHandoff = await frameHash(page);
  await seek(page, 'scene', deer, 0);
  expect(await frameHash(page)).toBe(beforeHandoff);

  await seek(page, 'scene', deer, .15);
  const lookingUp = (await snapshot(page)).scenes[deer]!;
  expect(lookingUp.look).toBeGreaterThan(0);
  expect(lookingUp.look).toBeLessThan(1);
  await seek(page, 'scene', deer, .64);
  const last = (await snapshot(page)).scenes[deer]!;
  expect(last.look).toBe(1);
  expect(last.land).toBe(1);
  expect(last.silhouette).toBe(1);
  await seek(page, 'scene', deer, .64, 6.08);
  const glance = (await snapshot(page)).scenes[deer]!;
  expect(glance.look).toBe(last.look);
  expect(glance.gaze).toBeLessThan(last.gaze);
  await seek(page, 'scene', deer, .64, 6.8);
  expect((await snapshot(page)).scenes[deer]!.meteor).toBeGreaterThan(.5);
  await seek(page, 'transition', deer, .76);
  expect(await frameHash(page)).toBe(stars);
  await seek(page, 'transition', deer, .51);
  expect(await frameHash(page)).toBe(middle);
  await seek(page, 'scene', sea, .42);
  expect(await frameHash(page)).toBe(image);
  expect((await snapshot(page)).renderer.surfaces).toBe(1);
});

test('stargazing plays without scrolling and the pause and replay controls govern its entrance', async ({ page }) => {
  await page.goto('?mode=solo&scene=' + deer);
  await ready(page);
  await expect.poll(async () => (await snapshot(page)).scenes[deer]?.stars).toBeGreaterThan(.25);
  const pause = page.getByRole('button', { name: '暂停动态' });
  await pause.click();
  const paused = await snapshot(page);
  expect(paused.paused).toBe(true);
  expect(paused.q).toBeLessThan(1);
  await page.waitForTimeout(300);
  expect((await snapshot(page)).q).toBe(paused.q);
  await page.getByRole('button', { name: '继续动态' }).click();
  await expect.poll(async () => (await snapshot(page)).scenes[deer]?.look, { timeout: 10_000 }).toBe(1);
  await expect.poll(async () => (await snapshot(page)).scenes[deer]?.gaze).toBeLessThan(.85);
  await page.getByRole('button', { name: '重播', exact: true }).click();
  await expect.poll(async () => (await snapshot(page)).scenes[deer]?.silhouette).toBe(0);
});

test('mobile reduced motion presents still underwater and stargazing compositions', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./#scene=deep-sea-of-time');
  await ready(page);
  expect((await snapshot(page)).scenes[sea]!.whale.visibility).toBe(1);
  const still = await frameHash(page);
  await seek(page, 'scene', sea, .42, 9);
  expect(await frameHash(page)).toBe(still);
  await page.getByRole('link', { name: /下一幕/ }).click();
  await ready(page);
  await expect(page).toHaveURL(/#scene=deer-stargazing/);
  await expect.poll(async () => (await snapshot(page)).scenes[deer]?.look).toBe(1);
  expect((await snapshot(page)).scenes[deer]!.silhouette).toBe(1);
  const night = await frameHash(page);
  await seek(page, 'scene', deer, .64, 4);
  expect(await frameHash(page)).toBe(night);
  await page.goto('?mode=solo&scene=' + deer);
  await ready(page);
  expect((await snapshot(page)).scenes[deer]!.look).toBe(1);
  expect((await snapshot(page)).scenes[deer]!.meteor).toBe(0);
});

test('@production underwater and stargazing both load directly under the Pages base', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  for (const [id, title] of [[sea, '时间的深海'], [deer, '如小鹿一样看星辰']] as const) {
    await page.goto('./#scene=' + id);
    await ready(page);
    await expect(page.getByRole('region', { name: title, exact: true })).toBeVisible();
    await page.goto('?mode=solo&scene=' + id);
    await ready(page);
    await expect(page.getByRole('region', { name: title, exact: true })).toBeVisible();
    await expect(page.locator('body')).toHaveAttribute('data-presentation', 'solo');
  }
  expect(errors).toEqual([]);
});
