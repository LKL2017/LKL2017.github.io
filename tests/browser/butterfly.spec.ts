import { test, expect, type Page } from '@playwright/test';

interface Actor { id: number; arm: number; slot: number; x: number; y: number; sourceX: number; sourceY: number; phase: number; morph: number; flap: number; pitch: number; generation: number; born: number; until: number }
interface Snapshot {
  ambientTime: number; paused: boolean;
  scenes: Record<string, { byArm: number[]; actors: Actor[] }>;
  segments: { kind: string; id: string; start: number; end: number }[];
  renderer: { draws: number; surfaces: number; backingPixels: number; pixelBudget: number };
}
const snapshot = (page: Page) => page.evaluate(() => window.__STUDY__!.snapshot()) as Promise<unknown> as Promise<Snapshot>;
const actors = async (page: Page) => (await snapshot(page)).scenes['stardust-butterfly']!.actors;
async function ready(page: Page) {
  await expect(page.locator('#canvas-host')).toHaveCSS('visibility', 'visible');
  await page.waitForFunction(() => ((window.__STUDY__?.snapshot().renderer as { draws?: number } | undefined)?.draws ?? 0) > 0);
}
async function pose(page: Page, time: number, progress?: number) {
  const before = (await snapshot(page)).renderer.draws;
  await page.evaluate(({ time, progress }) => {
    window.__STUDY__!.freezeTime(time);
    if (progress !== undefined) window.__STUDY__!.seek(progress);
  }, { time, progress });
  await expect.poll(async () => (await snapshot(page)).renderer.draws).toBeGreaterThan(before);
}
async function image(page: Page) {
  return page.locator('#canvas-host canvas').evaluate(element => {
    const source = element as HTMLCanvasElement, canvas = document.createElement('canvas');
    canvas.width = 240; canvas.height = 150;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!; ctx.drawImage(source, 0, 0, 240, 150);
    return Array.from(ctx.getImageData(0, 0, 240, 150).data);
  });
}

test('shared galaxy handoff keeps its sky and reverses the local star-to-wing transition', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('./'); await ready(page);
  const { segments } = await snapshot(page);
  const edge = segments.find(s => s.kind === 'transition' && s.id === 'stardust-butterfly')!;
  const scene = segments.find(s => s.kind === 'scene' && s.id === 'stardust-butterfly')!;
  const fullButterflies = (scene.start + scene.end) / 2;
  await pose(page, 9, edge.start - .00001); const original = await image(page);
  await pose(page, 9, edge.start); expect(await image(page)).toEqual(original);
  expect(await actors(page)).toEqual([]);
  const midpoint = (edge.start + edge.end) / 2;
  await pose(page, 3, midpoint);
  const earlyActors = await actors(page);
  expect(earlyActors.some(a => a.morph > .1 && a.morph < .95)).toBe(true);
  await pose(page, 9, edge.start - .00001); const laterSky = await image(page);
  expect(laterSky).toEqual(original);
  await pose(page, 9, midpoint);
  const middle = await image(page), middleActors = await actors(page);
  expect(middle).not.toEqual(original);
  expect(middleActors.some(a => a.morph > .1 && a.morph < .95)).toBe(true);
  const stages = (list: Actor[]) => list.map(({ id, morph, generation }) => ({ id, morph, generation }));
  expect(stages(middleActors)).toEqual(stages(earlyActors));
  await pose(page, 300, midpoint);
  expect(stages(await actors(page))).toEqual(stages(middleActors));
  const readyActor = middleActors.find(a => a.morph === 1)!;
  expect((await actors(page)).find(a => a.id === readyActor.id)?.flap).not.toBe(readyActor.flap);
  await pose(page, 9, fullButterflies); expect((await actors(page)).every(a => a.morph > .99)).toBe(true);
  await pose(page, 9, midpoint);
  expect(await image(page)).toEqual(middle);
  expect(await actors(page)).toEqual(middleActors);
  await pose(page, 9, edge.start - .00001); expect(await image(page)).toEqual(original);
  await expect(page.locator('#canvas-host canvas')).toHaveCount(1);
  const stats = (await snapshot(page)).renderer;
  expect(stats.surfaces).toBe(1); expect(stats.backingPixels).toBeLessThanOrEqual(stats.pixelBudget);
  await page.evaluate(() => window.__STUDY__!.starfield!.update({ starBrightness: 0 }));
  await pose(page, 9, edge.start - .00001); const nucleusOnly = await image(page);
  await pose(page, 9, fullButterflies); expect(await image(page)).toEqual(nucleusOnly);
  expect(errors).toEqual([]);
});

test('independent butterfly flight and outward migration keep five slots per arm and renew only a departing star', async ({ page }) => {
  await page.goto('?mode=solo&scene=stardust-butterfly'); await ready(page);
  await pose(page, 7); const initial = await actors(page);
  expect((await snapshot(page)).scenes['stardust-butterfly']!.byArm).toEqual([5,5]);
  await pose(page, 7.07); const next = await actors(page);
  expect(next.map(a => a.id)).toEqual(initial.map(a => a.id));
  expect(next.some((a, i) => Math.abs(a.flap - initial[i]!.flap) > .3)).toBe(true);
  expect(next.some((a, i) => Math.hypot(a.x - initial[i]!.x, a.y - initial[i]!.y) > .1)).toBe(true);
  expect(next.every((a, i) => a.phase > initial[i]!.phase)).toBe(true);
  const outgoing = next.reduce((a, b) => a.until < b.until ? a : b);
  const birthTime = outgoing.until;
  await pose(page, birthTime + .01);
  const replaced = (await actors(page)).find(a => a.arm === outgoing.arm && a.slot === outgoing.slot)!;
  expect(replaced.id).not.toBe(outgoing.id); expect(replaced.generation).toBe(outgoing.generation + 1);
  expect(replaced.morph).toBeLessThan(.01);
  await pose(page, birthTime + .8);
  const growing = (await actors(page)).find(a => a.arm === outgoing.arm && a.slot === outgoing.slot)!;
  expect(growing.morph).toBeGreaterThan(.1); expect(growing.morph).toBeLessThan(.9);
  await pose(page, replaced.born + 1.6);
  expect((await actors(page)).find(a => a.arm === outgoing.arm && a.slot === outgoing.slot)!.morph).toBe(1);
  await pose(page, 7); expect(await actors(page)).toEqual(initial);
  await pose(page, 120); expect((await snapshot(page)).scenes['stardust-butterfly']!.byArm).toEqual([5,5]);
  await page.getByRole('button', { name: '重播', exact: true }).click();
  await pose(page, 0);
  await pose(page, 3.2); expect((await actors(page)).every(a => a.morph < .1)).toBe(true);
  await pose(page, 4.8); expect((await actors(page)).some(a => a.morph > .99)).toBe(true);
  expect((await actors(page)).some(a => a.morph === 0)).toBe(true);
});

test('butterflies keep their own flight when the star current is stopped', async ({ page }) => {
  await page.goto('?mode=solo&scene=stardust-butterfly'); await ready(page);
  await pose(page, 9);
  await page.evaluate(() => window.__STUDY__!.starfield!.update({ flowSpeed: 0 }));
  await pose(page, 9); const before = await actors(page);
  let maxTravel = 0;
  // A butterfly can loop back near its starting point, so sample along the flight.
  for (const time of [9.4, 9.8, 10.5]) {
    await pose(page, time);
    const after = await actors(page);
    for (const actor of before) {
      const next = after.find(a => a.id === actor.id)!;
      expect(next.sourceX).toBeCloseTo(actor.sourceX, 8); expect(next.sourceY).toBeCloseTo(actor.sourceY, 8);
      maxTravel = Math.max(maxTravel, Math.hypot(next.x - actor.x, next.y - actor.y));
    }
  }
  expect(maxTravel).toBeGreaterThan(5);
});

test('mobile direct entry, orientation and environment controls retain a bounded live scene', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage(), errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(new URL('?mode=solo&scene=stardust-butterfly', baseURL).href); await ready(page);
    await pose(page, 7); const original = await actors(page);
    await page.setViewportSize({ width: 430, height: 844 });
    await expect.poll(() => page.evaluate(() => (window.__STUDY__!.snapshot().viewport as { width: number }).width)).toBe(430);
    expect((await actors(page)).filter(a => original.some(b => b.id === a.id)).length).toBeGreaterThan(5);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect.poll(() => page.evaluate(() => (window.__STUDY__!.snapshot().viewport as { width: number }).width)).toBe(844);
    await pose(page, 9);
    expect((await snapshot(page)).scenes['stardust-butterfly']!.byArm).toEqual([5,5]);
    const stats = (await snapshot(page)).renderer; expect(stats.surfaces).toBe(1); expect(stats.backingPixels).toBeLessThanOrEqual(stats.pixelBudget);
    await page.evaluate(() => window.__STUDY__!.freezeTime(undefined));
    await page.getByRole('button', { name: '暂停动态', exact: true }).click();
    const paused = await actors(page); await page.waitForTimeout(100); expect(await actors(page)).toEqual(paused);
    await page.getByRole('button', { name: '继续动态', exact: true }).click();
    await expect.poll(async () => (await actors(page))[0]!.flap).not.toBe(paused[0]!.flap);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

test('reduced-motion butterflies remain static and can navigate between scenes without losing the sky', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage(); await page.goto(new URL('#scene=stardust-butterfly', baseURL).href); await ready(page);
    expect((await snapshot(page)).paused).toBe(true);
    expect((await snapshot(page)).scenes['stardust-butterfly']!.byArm).toEqual([5,5]);
    const before = await image(page); await page.waitForTimeout(120); expect(await image(page)).toEqual(before);
    await page.getByRole('link', { name: '上一幕', exact: true }).click(); await ready(page);
    await expect(page).toHaveURL(/#scene=galaxy/);
    await expect.poll(async () => (await image(page)).some((value, i) => value !== before[i])).toBe(true);
    await page.waitForTimeout(250);
    await page.getByRole('link', { name: '下一幕', exact: true }).click(); await ready(page);
    await expect.poll(async () => (await image(page)).every((value, i) => value === before[i])).toBe(true);
    await expect(page.locator('#scene-description')).toContainText('错峰生出双翼');
  } finally { await context.close(); }
});

test('@production butterfly solo and story deep links work under the deployed base path', async ({ page }) => {
  const errors: string[] = [], missing: string[] = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('response', r => { if (r.status() >= 400) missing.push(r.url()); });
  await page.goto('?mode=solo&scene=stardust-butterfly');
  await expect(page.locator('#canvas-host')).toHaveCSS('visibility', 'visible');
  await expect(page.locator('#solo-play')).toBeHidden();
  await expect(page.locator('#scene-description')).toContainText('错峰生出双翼');
  await page.getByRole('link', { name: '回到故事', exact: true }).click();
  await expect(page).toHaveURL(/#scene=stardust-butterfly/);
  await expect(page.locator('#canvas-host')).toHaveCSS('visibility', 'visible');
  await page.getByRole('link', { name: '上一幕', exact: true }).click();
  await expect(page).toHaveURL(/#scene=galaxy/);
  await expect(page.locator('#canvas-host')).toHaveCSS('visibility', 'visible');
  expect(errors).toEqual([]); expect(missing).toEqual([]);
});

test('a failed butterfly module has a recovery path for the same independent entry', async ({ page }) => {
  const path = '**/src/scenes/stardust-butterfly/index.ts*';
  await page.route(path, route => route.abort());
  await page.goto('?mode=solo&scene=stardust-butterfly');
  await expect(page.locator('#retry')).toBeVisible();
  await expect(page.locator('#load-message')).toContainText('暂未载入');
  await page.unroute(path);
  await page.getByRole('button', { name: '重新载入', exact: true }).click();
  await ready(page);
  await expect.poll(async () => (await snapshot(page)).scenes['stardust-butterfly']?.byArm).toEqual([5,5]);
  await expect(page.locator('#canvas-host canvas')).toHaveCount(1);
});
