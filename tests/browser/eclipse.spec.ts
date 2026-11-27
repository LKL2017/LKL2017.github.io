import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';

interface Segment { id: string; kind: string; start: number; end: number }
interface Snapshot {
  progress: number;
  q: number;
  paused: boolean;
  renderer: { draws: number; surfaces: number };
  segments: Segment[];
  scenes: Record<string, {
    armTravel?: number[]; visibleInFrame?: number; dimming?: number; ember?: number;
    diamond?: number; corona?: number; uncover?: number; open?: number; diverted?: number; rain?: number;
    star?: { body: number; longTips: number; shortTips: number; ignition: number; cooling: number };
    sun?: { x: number; y: number; radius: number };
    flare?: { index: number; x: number; y: number; intensity: number };
    starTop?: number; handleBottom?: number;
    handleLift?: number; leftOpen?: number; rightOpen?: number; rimFlex?: number; dripping?: number;
    tipHeightDifference?: number;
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

test('wheel gestures play the eclipse in both directions and a burst stays within one step', async ({ page }) => {
  await page.goto('./#scene=star-devouring');
  await ready(page);
  const { segments } = await snapshot(page);
  test.setTimeout(45_000);
  await page.mouse.move(720, 450);

  async function roll(delta: number, destination: string, edge: Segment, burst = false) {
    const trace = await page.evaluateHandle(() => {
      const samples: number[] = [];
      let frame = 0;
      function sample() {
        samples.push(Number(window.__STUDY__!.snapshot().progress));
        frame = requestAnimationFrame(sample);
      }
      sample();
      return { samples, stop: () => cancelAnimationFrame(frame) };
    });
    try {
      await page.mouse.wheel(0, delta);
      if (burst) {
        for (const extra of [-delta, delta, delta, -delta, delta]) await page.mouse.wheel(0, extra);
      }
      await expect(page).toHaveURL(new RegExp('#scene=' + destination + '$'));
      return await trace.evaluate(({ samples }, { start, end }) => samples.map(progress => (progress - start) / (end - start)), edge);
    } finally {
      await trace.evaluate(({ stop }) => stop());
      await trace.dispose();
    }
  }

  for (const [from, to, checkpoint] of [
    ['star-devouring', 'total-eclipse', .50], ['total-eclipse', 'sun', .50], ['sun', 'sun-umbrella', .88],
  ] as const) {
    const edge = byId(segments, 'transition', to);
    const trace = await roll(750, to, edge, true);
    expect(trace.some(q => q > .20 && q < .80)).toBe(true);
    expect(trace.every((q, index) => q >= (trace[index - 1] ?? q))).toBe(true);
    const landing = byId(segments, 'scene', to);
    expect((await snapshot(page)).progress).toBeCloseTo(landing.start + checkpoint * (landing.end - landing.start), 10);
    const pose = () => snapshot(page).then(state => state.scenes[to]);
    if (from === 'star-devouring') await expect.poll(pose).toMatchObject({ uncover: 0, corona: 1, open: 0 });
    if (from === 'total-eclipse') await expect.poll(pose).toMatchObject({ uncover: 1, open: 0, star: { body: 0 } });
    if (from === 'sun') await expect.poll(pose).toMatchObject({ uncover: 1, open: 1 });
    await page.waitForTimeout(250);
  }
  for (const [from, to] of [['sun-umbrella', 'sun'], ['sun', 'total-eclipse'], ['total-eclipse', 'star-devouring']] as const) {
    const trace = await roll(-750, to, byId(segments, 'transition', from));
    expect(trace.some(q => q > .20 && q < .80)).toBe(true);
    expect(trace.every((q, index) => q <= (trace[index - 1] ?? q))).toBe(true);
    await page.waitForTimeout(250);
  }
});

test('the eclipse reveals the sun, the Moravian star forms, and the umbrella opens on a phone viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./#scene=star-devouring');
  await ready(page);
  await page.evaluate(() => { window.__STUDY__!.freezeTime(6.4); window.__STUDY__!.quality('balanced'); });
  const { segments } = await snapshot(page);
  const ingress = byId(segments, 'transition', 'total-eclipse');
  const egress = byId(segments, 'transition', 'sun');
  let poseId = 'sun-umbrella';
  const seekEclipse = (reveal: number, time?: number) => {
    poseId = reveal < .5 ? 'total-eclipse' : 'sun';
    return seek(page, reveal < .5 ? ingress : egress, reveal < .5 ? reveal * 2 : reveal * 2 - 1, time);
  };
  const umbrella = byId(segments, 'scene', 'sun-umbrella');
  const sun = async () => (await snapshot(page)).scenes[poseId]!;
  await seekEclipse(.145);
  expect((await sun()).diamond).toBeGreaterThan(.95);
  await seekEclipse(.38);
  expect(await sun()).toMatchObject({ corona: 1, diamond: 0, uncover: 0, open: 0, rain: 0 });
  const totality = await image(page);
  await seekEclipse(.64);
  expect(await image(page)).toBe(totality);
  await seekEclipse(.64, 7.95);
  expect(await image(page)).not.toBe(totality);
  await seekEclipse(.74);
  expect((await sun()).uncover).toBeGreaterThan(.01);
  expect((await sun()).uncover).toBeLessThan(.03);
  await seekEclipse(.86);
  expect((await sun()).uncover).toBeGreaterThan(.1);
  expect((await sun()).uncover).toBeLessThan(1);
  poseId = 'sun-umbrella';
  await seek(page, umbrella, .15);
  expect(await sun()).toMatchObject({ uncover: 1, open: 0, rain: 0, star: { body: 0 } });
  await seek(page, umbrella, .28);
  const forming = (await sun()).star!;
  expect(forming.body).toBeGreaterThan(0);
  expect(forming.longTips).toBeGreaterThan(0);
  expect(forming.shortTips).toBe(0);
  expect(forming.cooling).toBeGreaterThan(.5);
  const intermediate = await image(page);
  await seek(page, umbrella, .465);
  expect(await sun()).toMatchObject({ open: 0, rain: 0, star: { body: 1, longTips: 1, shortTips: 1, ignition: 1 } });
  await seek(page, umbrella, .60);
  const star = await image(page);
  await seek(page, umbrella, .60, 8.1);
  expect(await image(page)).not.toBe(star);
  expect(await sun()).toMatchObject({ open: 0, rain: 0, star: { body: 1, longTips: 1, shortTips: 1, ignition: 0, cooling: 1 } });
  await seek(page, umbrella, .69);
  expect(await sun()).toMatchObject({ open: 0, leftOpen: 0, rightOpen: 0 });
  expect((await sun()).handleLift).toBeGreaterThan(.2);
  await seek(page, umbrella, .76, 9.3);
  const openingFrame = await image(page);
  const unfolding = await sun();
  expect(unfolding.rightOpen! - unfolding.leftOpen!).toBeGreaterThan(.25);
  await seek(page, umbrella, .848);
  expect((await sun()).rimFlex).toBeGreaterThan(.9);
  await seek(page, umbrella, .88);
  const covered = await sun();
  expect(covered).toMatchObject({ uncover: 1, open: 1, star: { longTips: 1, shortTips: 1 } });
  expect(covered.diverted).toBeGreaterThan(0);
  expect(covered.starTop! - covered.handleBottom!).toBeGreaterThan(5);
  await seek(page, umbrella, .96, 9.3);
  expect(await sun()).toMatchObject({ open: 1, leftOpen: 1, rightOpen: 1, rimFlex: 0 });
  expect((await sun()).tipHeightDifference).toBeGreaterThan(10);
  const settledFrame = await image(page);
  await seek(page, umbrella, .96, 9.52);
  expect(await image(page)).not.toBe(settledFrame);
  let drips = 0;
  for (let step = 0; step < 20 && drips === 0; step++) {
    await seek(page, umbrella, .96, 9 + step * .07);
    drips = (await sun()).dripping!;
  }
  expect(drips).toBeGreaterThan(0);
  await seek(page, umbrella, .76, 9.3);
  expect(await image(page)).toBe(openingFrame);
  await seek(page, umbrella, .74, 15.1);
  const opening = await sun();
  expect(opening.open).toBeGreaterThan(0);
  expect(opening.starTop! - opening.handleBottom!).toBeGreaterThan(5);
  await seek(page, umbrella, .28);
  expect(await image(page)).toBe(intermediate);
  await seekEclipse(.38);
  expect(await image(page)).toBe(totality);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(async () => (await snapshot(page)).paused).toBe(true);
  await seekEclipse(.50);
  const still = await image(page);
  await page.waitForTimeout(160);
  expect(await image(page)).toBe(still);
  poseId = 'sun-umbrella';
  await seek(page, umbrella, .52);
  expect(await sun()).toMatchObject({ open: 0, star: { longTips: 1, shortTips: 1, ignition: 0 } });
  const stillStar = await image(page);
  await seek(page, umbrella, .52, 6.63);
  expect(await image(page)).toBe(stillStar);
  expect((await sun()).flare).toBeUndefined();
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

test('the solar halo spreads from the exposed arc and cools during contraction', async ({ page }) => {
  await page.goto('./#scene=star-devouring');
  await ready(page);
  const { segments } = await snapshot(page);
  const edge = byId(segments, 'transition', 'sun');
  const umbrella = byId(segments, 'scene', 'sun-umbrella');
  const sampleLight = (id = 'sun-umbrella') => page.locator('#canvas-host canvas').evaluate((canvas: HTMLCanvasElement, sceneId) => {
    const { x, y, radius } = (window.__STUDY__!.snapshot().scenes as {
      [key: string]: { sun: { x: number; y: number; radius: number } };
    })[sceneId]!.sun;
    const scale = canvas.width / canvas.clientWidth;
    const pixel = new OffscreenCanvas(1, 1).getContext('2d')!;
    return [-1.75, -.2, 0, .2, 1.75].map(offset => {
      pixel.clearRect(0, 0, 1, 1);
      pixel.drawImage(canvas, Math.round((x + offset * radius) * scale), Math.round(y * scale), 1, 1, 0, 0, 1, 1);
      const [red, , blue] = pixel.getImageData(0, 0, 1, 1).data;
      return { red: red!, blue: blue! };
    });
  }, id);
  await seek(page, edge, .56);
  const arc = await sampleLight('sun');
  expect(arc[4]!.red).toBeGreaterThan(arc[0]!.red + 12);

  await seek(page, umbrella, .0612);
  const crest = await sampleLight();
  const crestFrame = await image(page);
  await seek(page, umbrella, .15);
  const solar = await sampleLight();
  await seek(page, umbrella, .205);
  const contracting = (await snapshot(page)).scenes['sun-umbrella']!.star!;
  expect(contracting).toMatchObject({ longTips: 0, shortTips: 0 });
  expect(contracting.body).toBeGreaterThan(0);
  expect(contracting.cooling).toBeGreaterThan(0);
  await seek(page, umbrella, .30);
  const cooled = await sampleLight();
  expect(solar[1]!.red).toBeGreaterThan(solar[1]!.blue + 12);
  expect(cooled[1]!.blue).toBeGreaterThan(cooled[1]!.red + 30);
  expect(cooled[3]!.blue).toBeGreaterThan(cooled[3]!.red + 30);
  await seek(page, umbrella, .44);
  const formed = await sampleLight();
  await seek(page, umbrella, .61);
  const blue = await sampleLight();
  for (const side of [0, 4]) {
    expect(solar[side]!.red).toBeGreaterThan(18);
    expect(crest[side]!.red).toBeGreaterThan(solar[side]!.red);
    expect(formed[side]!.blue).toBeLessThan(16);
    expect(blue[side]!.red).toBeLessThan(16);
    expect(blue[side]!.blue).toBeLessThan(16);
  }
  expect(blue[2]!.blue).toBeGreaterThan(210);
  expect(blue[2]!.blue).toBeGreaterThan(blue[2]!.red + 60);
  expect(blue[3]!.blue).toBeGreaterThan(120);
  await seek(page, umbrella, .30);
  expect(await sampleLight()).toEqual(cooled);
  await seek(page, umbrella, .0612);
  expect(await image(page)).toBe(crestFrame);
});

test('light flows across the blue star and gives successive tips a localized accent', async ({ page }) => {
  await page.goto('./#scene=sun-umbrella');
  await ready(page);
  const segment = byId((await snapshot(page)).segments, 'scene', 'sun-umbrella');
  const flare = async () => (await snapshot(page)).scenes['sun-umbrella']!.flare;
  await seek(page, segment, .61, 6.4);
  expect(await flare()).toBeUndefined();
  const interlude = await image(page);
  await seek(page, segment, .61, 6.63);
  const first = (await flare())!;
  const sun = (await snapshot(page)).scenes['sun-umbrella']!.sun!;
  expect(first.intensity).toBeGreaterThan(.8);
  const peak = await page.locator('#canvas-host canvas').evaluate((canvas: HTMLCanvasElement, { first, sun }) => {
    const scale = canvas.width / canvas.clientWidth;
    const x = (first.x + (sun.x - first.x) * .05) * scale;
    const y = (first.y + (sun.y - first.y) * .05) * scale;
    const pixel = new OffscreenCanvas(5, 5).getContext('2d')!;
    pixel.drawImage(canvas, Math.round(x) - 2, Math.round(y) - 2, 5, 5, 0, 0, 5, 5);
    const pixels = Array.from(pixel.getImageData(0, 0, 5, 5).data);
    return Math.max(...pixels.filter((_, index) => index % 4 === 2));
  }, { first, sun });
  expect(peak).toBeGreaterThan(190);
  const firstFrame = await image(page);
  expect(firstFrame).not.toBe(interlude);
  await seek(page, segment, .61, 8.08);
  const later = (await flare())!;
  expect(later.intensity).toBeGreaterThan(.8);
  expect(later.index).not.toBe(first.index);
  await seek(page, segment, .96, 9.30);
  expect((await flare())!.intensity).toBeGreaterThan(.8);
  await seek(page, segment, .61, 6.63);
  expect(await image(page)).toBe(firstFrame);
});

test('@production eclipse and independent shelter load under the deployed base path', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  for (const [id, title] of [['total-eclipse', '日全食'], ['sun', '太阳']] as const) {
    await page.goto('#scene=' + id);
    await ready(page);
    await expect(page.locator('#story')).toHaveAttribute('aria-label', title);
    await page.getByRole('link', { name: '独立观看', exact: true }).click();
    await ready(page);
    await expect(page).toHaveURL(url => url.searchParams.get('mode') === 'solo' && url.searchParams.get('scene') === id);
  }
  await page.goto('./#scene=sun');
  await ready(page);
  await page.getByRole('link', { name: '下一幕', exact: true }).click();
  await expect(page).toHaveURL(/#scene=sun-umbrella/);
  await ready(page);
  await expect(page.locator('#scene-description')).toContainText('星伞');
  await page.getByRole('link', { name: '独立观看', exact: true }).click();
  await expect(page).toHaveURL(/\?mode=solo&scene=sun-umbrella/);
  await ready(page);
  await expect(page.getByRole('button', { name: '重播', exact: true })).toBeVisible();
  await expect(page.locator('#canvas-host canvas')).toHaveCount(1);
  expect(errors).toEqual([]);
});
