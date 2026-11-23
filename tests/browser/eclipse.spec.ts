import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';

interface Segment { id: string; kind: string; start: number; end: number }
interface Snapshot {
  q: number;
  paused: boolean;
  renderer: { draws: number; surfaces: number };
  segments: Segment[];
  scenes: Record<string, {
    armTravel?: number[]; visibleInFrame?: number; dimming?: number; ember?: number;
    diamond?: number; corona?: number; uncover?: number; open?: number; diverted?: number; rain?: number;
  }>;
  resources: { id: string }[];
}

const snapshot = async (page: Page) => (await page.evaluate(() => window.__STUDY__!.snapshot())) as unknown as Snapshot;
async function image(page: Page) {
  const pixels = await page.locator('#canvas-host canvas').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  return createHash('sha256').update(pixels).digest('hex');
}
const ready = (page: Page) => expect(page.locator('#canvas-host')).toHaveCSS('visibility', 'visible');
const byId = (segments: Segment[], kind: string, id: string) => segments.find(segment => segment.kind === kind && segment.id === id)!;

async function seek(page: Page, segment: Segment, q: number, time = 6.4) {
  const progress = segment.start + (segment.end - segment.start) * q;
  const before = await page.evaluate(({ progress, time }) => {
    const api = window.__STUDY__!;
    const draws = (api.snapshot().renderer as { draws: number }).draws;
    api.freezeTime(time);
    api.seek(progress);
    return draws;
  }, { progress, time });
  await expect.poll(async () => (await snapshot(page)).renderer.draws).toBeGreaterThan(before);
}

test('last butterflies finish leaving before the nucleus contracts, and reverse seeking reconstructs the frame', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('./');
  await ready(page);
  await page.evaluate(() => { window.__STUDY__!.freezeTime(6.4); window.__STUDY__!.quality('balanced'); });
  const { segments } = await snapshot(page);
  const edge = byId(segments, 'transition', 'star-devouring');
  const devouring = byId(segments, 'scene', 'star-devouring');
  await seek(page, edge, .25);
  const before = await image(page);
  expect((await snapshot(page)).scenes['stardust-butterfly']!.visibleInFrame).toBeGreaterThan(0);
  await seek(page, edge, .88);
  expect((await snapshot(page)).scenes['stardust-butterfly']!.visibleInFrame).toBe(0);
  const nucleus = await image(page);
  await seek(page, devouring, 0);
  expect(await image(page)).toBe(nucleus);
  await seek(page, devouring, .49);
  const infall = await image(page);
  const pose = (await snapshot(page)).scenes['star-devouring']!;
  expect(pose.dimming).toBeGreaterThan(.9);
  expect(infall).not.toBe(nucleus);
  await seek(page, devouring, .49, 7.2);
  expect((await snapshot(page)).scenes['star-devouring']).toEqual(pose);
  expect(await image(page)).not.toBe(infall);
  await seek(page, devouring, .49);
  expect(await image(page)).toBe(infall);
  await seek(page, edge, .25);
  expect(await image(page)).toBe(before);
  const state = await snapshot(page);
  expect(state.renderer.surfaces).toBe(1);
  expect(state.resources.length).toBeLessThanOrEqual(2);
  expect(errors).toEqual([]);
});

test('a large wheel step still lands on a visible departing tail', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./#scene=stardust-butterfly');
  await ready(page);
  const edge = byId((await snapshot(page)).segments, 'transition', 'star-devouring');
  await seek(page, edge, .025);
  await page.mouse.move(720, 450);
  await page.mouse.wheel(0, 750);
  await expect.poll(async () => (await snapshot(page)).q).toBeGreaterThan(.50);
  const landed = await snapshot(page);
  expect(landed.q).toBeLessThan(.60);
  expect(landed.scenes['stardust-butterfly']!.visibleInFrame).toBeGreaterThan(0);
});

test('totality holds its geometry as the corona evolves, then reveals the sun and star rain on a phone viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./#scene=star-devouring');
  await ready(page);
  await page.evaluate(() => { window.__STUDY__!.freezeTime(6.4); window.__STUDY__!.quality('balanced'); });
  const { segments } = await snapshot(page);
  const edge = byId(segments, 'transition', 'sun-umbrella');
  const umbrella = byId(segments, 'scene', 'sun-umbrella');
  const sun = async () => (await snapshot(page)).scenes['sun-umbrella']!;
  await seek(page, edge, .145);
  expect((await sun()).diamond).toBeGreaterThan(.95);
  await seek(page, edge, .38);
  expect(await sun()).toMatchObject({ corona: 1, diamond: 0, uncover: 0, open: 0, rain: 0 });
  const totality = await image(page);
  await seek(page, edge, .64);
  expect(await image(page)).toBe(totality);
  await seek(page, edge, .64, 7.95);
  expect(await image(page)).not.toBe(totality);
  await seek(page, edge, .74);
  expect((await sun()).uncover).toBeGreaterThan(.01);
  expect((await sun()).uncover).toBeLessThan(.03);
  await seek(page, edge, .86);
  expect((await sun()).uncover).toBeGreaterThan(.1);
  expect((await sun()).uncover).toBeLessThan(1);
  await seek(page, umbrella, .16);
  expect(await sun()).toMatchObject({ uncover: 1, open: 0 });
  expect((await sun()).rain).toBeGreaterThan(0);
  await seek(page, umbrella, .88);
  expect(await sun()).toMatchObject({ uncover: 1, open: 1 });
  expect((await sun()).diverted).toBeGreaterThan(0);
  await seek(page, edge, .38);
  expect(await image(page)).toBe(totality);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(async () => (await snapshot(page)).paused).toBe(true);
  await seek(page, edge, .50);
  const still = await image(page);
  await page.waitForTimeout(160);
  expect(await image(page)).toBe(still);
});

test('independent sun playback pauses and replays, and reduced motion opens on a stable shelter', async ({ page }) => {
  await page.goto('?mode=solo&scene=sun-umbrella');
  await ready(page);
  const q = async () => (await snapshot(page)).q;
  await expect.poll(q).toBeGreaterThan(.07);
  await page.getByRole('button', { name: '暂停动态', exact: true }).click();
  const stopped = await q();
  const frozen = await image(page);
  await page.waitForTimeout(160);
  expect(await q()).toBe(stopped);
  expect(await image(page)).toBe(frozen);
  await page.getByRole('button', { name: '继续动态', exact: true }).click();
  await expect.poll(q).toBeGreaterThan(stopped);
  await page.getByRole('button', { name: '重播', exact: true }).click();
  expect(await q()).toBeLessThan(stopped);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(async () => (await snapshot(page)).scenes['sun-umbrella']!.open).toBe(1);
  await page.getByRole('button', { name: '重播', exact: true }).click();
  expect(await q()).toBe(1);
  expect((await snapshot(page)).paused).toBe(true);
});

test('@production eclipse and independent shelter load under the deployed base path', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('#scene=star-devouring');
  await ready(page);
  await page.getByRole('link', { name: '下一幕', exact: true }).click();
  await expect(page).toHaveURL(/#scene=sun-umbrella/);
  await ready(page);
  await expect(page.locator('#scene-description')).toContainText('钻石环');
  await page.getByRole('link', { name: '独立观看', exact: true }).click();
  await expect(page).toHaveURL(/\?mode=solo&scene=sun-umbrella/);
  await ready(page);
  await expect(page.getByRole('button', { name: '重播', exact: true })).toBeVisible();
  await expect(page.locator('#canvas-host canvas')).toHaveCount(1);
  expect(errors).toEqual([]);
});
