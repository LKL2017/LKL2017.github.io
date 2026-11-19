import { chromium } from '@playwright/test';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';

const directory = new URL('../docs/evidence/starfield/', import.meta.url);
const base = process.env.STUDY_URL ?? 'http://127.0.0.1:5173/';
const sizes = [
  { name: 'desktop', width: 1440, height: 900, dpr: 1.5, mobile: false },
  { name: 'mobile', width: 390, height: 844, dpr: 3, mobile: true },
  { name: 'compact', width: 618, height: 691, dpr: 1.5, mobile: false },
];
await fs.mkdir(directory, { recursive: true });
const browser = await chromium.launch({ channel: process.env.CI ? undefined : 'chrome', headless: true });
const evidence = {
  date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date()),
  capturedAt: new Date().toISOString(), browser: browser.version(),
  note: 'Headless local browser; mobile is emulation. Screenshots use CSS pixels. Frame gaps do not measure GPU completion.',
  captures: [], devices: [], messages: [],
};
const listen = (page, name) => {
  page.on('console', message => {
    if (['error', 'warning'].includes(message.type())) evidence.messages.push({ name, type: message.type(), text: message.text() });
  });
  page.on('pageerror', error => evidence.messages.push({ name, type: 'pageerror', text: error.message }));
};
try {
  for (const size of sizes) {
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.dpr, isMobile: size.mobile, hasTouch: size.mobile });
    try {
      const page = await context.newPage(); listen(page, size.name);
      await page.goto(new URL('?mode=solo&scene=starfield', base).href);
      await page.waitForFunction(() => window.__STUDY__?.snapshot().resources?.[0]?.status === 'ready');
      const hashes = [];
      for (const [pose, q, t] of [['intro-start',.5,0],['intro-middle',.5,1.4],['entry', 0, 3], ['middle', .5, 3], ['exit', 1, 3], ['motion', .5, 9]]) {
        const before = await page.evaluate(() => window.__STUDY__.snapshot().renderer.draws);
        await page.evaluate(({ q, t }) => { window.__STUDY__.freezeTime(t); window.__STUDY__.seek(q); }, { q, t });
        await page.waitForFunction(count => window.__STUDY__.snapshot().renderer.draws > count, before);
        const png = await page.screenshot({ scale: 'css' });
        const sha256 = createHash('sha256').update(png).digest('hex');
        const file = `${size.name}-${['intro-start','intro-middle','motion'].includes(pose) ? pose : 'middle'}.png`;
        if (['intro-start','intro-middle','middle','motion'].includes(pose)) await fs.writeFile(new URL(file, directory), png);
        if (['entry','middle','exit'].includes(pose)) hashes.push(sha256);
        evidence.captures.push({ viewport: size.name, pose, q, t, file, sha256 });
      }
      if (new Set(hashes).size !== 1) throw new Error(`${size.name}: framing changed between q=0/.5/1 at fixed t`);
      await page.evaluate(() => window.__STUDY__.freezeTime(undefined));
      await page.waitForFunction(() => Number(window.__STUDY__.snapshot().ambientTime) > 3.1);
      const performance = await page.evaluate(async () => {
        const gaps = [], end = window.performance.now() + 5000;
        let last = 0, count = window.__STUDY__.snapshot().renderer.draws;
        await new Promise(resolve => {
          function sample(now) {
            const next = window.__STUDY__.snapshot().renderer.draws;
            if (next !== count) { if (last) gaps.push(now - last); last = now; count = next; }
            if (now < end) requestAnimationFrame(sample); else resolve();
          }
          requestAnimationFrame(sample);
        });
        gaps.sort((a, b) => a - b);
        return { seconds: 5, samples: gaps.length, p50: gaps[Math.floor(gaps.length * .5)], p95: gaps[Math.floor(gaps.length * .95)], snapshot: window.__STUDY__.snapshot() };
      });
      evidence.devices.push({ ...size, simulation: true, ...performance });
    } finally { await context.close(); }
  }
  const reduced = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  try {
    const page = await reduced.newPage(); listen(page, 'reduced');
    await page.goto(base);
    await page.waitForFunction(() => window.__STUDY__?.snapshot().renderer?.draws > 0);
    await page.screenshot({ path: new URL('reduced-motion.png', directory).pathname, scale: 'css' });
    evidence.reduced = await page.evaluate(() => window.__STUDY__.snapshot());
  } finally { await reduced.close(); }
  const paletteContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
  try {
    const page = await paletteContext.newPage(); listen(page, 'palettes');
    await page.goto(new URL('?mode=solo&scene=starfield&tint=1',base).href);
    await page.waitForFunction(() => window.__STUDY__?.snapshot().resources?.[0]?.status === 'ready');
    evidence.palettes=[];
    for (const palette of ['blue-violet','green-flow','rose-tide']) {
      const before=await page.evaluate(()=>window.__STUDY__.snapshot().renderer.draws);
      await page.evaluate(palette=>{
        window.__STUDY__.starfield.update({ribbonPalette:palette,coreTintAmount:.8,ribbonWidth:1,ribbonSpeed:1});
        window.__STUDY__.freezeTime(3);window.__STUDY__.seek(.5);
      },palette);
      await page.waitForFunction(count=>window.__STUDY__.snapshot().renderer.draws>count,before);
      const file=`palette-${palette}.png`;
      await page.screenshot({path:new URL(file,directory).pathname,scale:'css'});
      evidence.palettes.push({palette,file,q:.5,t:3,settings:await page.evaluate(()=>window.__STUDY__.starfield.snapshot())});
    }
  } finally { await paletteContext.close(); }
} finally { await browser.close(); }
await fs.writeFile(new URL('state.json', directory), JSON.stringify(evidence, null, 2) + '\n');
console.log(JSON.stringify({ date: evidence.date, browser: evidence.browser, devices: evidence.devices.map(({ name, p95 }) => ({ name, p95 })), messageCount: evidence.messages.length }, null, 2));
if (evidence.messages.length) process.exitCode = 1;
