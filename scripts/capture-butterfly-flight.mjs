import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';

const directory = new URL('../docs/evidence/butterfly-flight/', import.meta.url);
const previous = process.argv.includes('--confirm') ? JSON.parse(await fs.readFile(new URL('state.json', directory), 'utf8')) : undefined;
const base = process.env.STUDY_URL ?? 'http://127.0.0.1:4173/';
await fs.mkdir(directory, { recursive: true });
const browser = await chromium.launch({ channel: process.env.CI ? undefined : 'chrome', headless: true });
const evidence = { date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date()), browser: browser.version(), seed: 20261120, galaxySeed: 20261116,
  note: 'Actual PixiJS/WebGL. Mobile/landscape are browser emulation. Draw intervals do not measure GPU completion or true-device performance.', captures: [], devices: [], messages: [] };
async function ready(page) {
  await page.waitForFunction(() => window.__STUDY__?.snapshot().renderer?.draws > 0 && document.querySelector('#canvas-host').style.visibility === 'visible');
}
async function pose(page, q, t) {
  const draws = await page.evaluate(() => window.__STUDY__.snapshot().renderer.draws);
  await page.evaluate(({ q, t }) => { window.__STUDY__.freezeTime(t); window.__STUDY__.seek(q); }, { q, t });
  await page.waitForFunction(before => window.__STUDY__.snapshot().renderer.draws > before, draws);
}
async function capture(page, file, q, t) {
  await pose(page, q, t);
  const png = await page.locator('#canvas-host canvas').screenshot({ scale: 'css' });
  await fs.writeFile(new URL(file, directory), png);
  const snapshot = await page.evaluate(() => window.__STUDY__.snapshot());
  evidence.captures.push({ file, q, t, sha256: createHash('sha256').update(png).digest('hex'), viewport: snapshot.viewport,
    activationTimes: snapshot.activationTimes, scene: snapshot.scenes['stardust-butterfly'] });
}
async function record(page, file, start, seconds) {
  const bytes = await page.evaluate(async ({ start, seconds }) => {
    const stream = document.querySelector('#canvas-host canvas').captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 3000000 });
    const chunks = []; recorder.ondataavailable = e => chunks.push(e.data);
    const result = new Promise(resolve => { recorder.onstop = async () => resolve(Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()))); });
    window.__STUDY__.freezeTime(start); recorder.start(); const from = performance.now();
    await new Promise(resolve => { function frame(now) {
      window.__STUDY__.freezeTime(start + (now-from)/1000);
      if (now-from < seconds*1000) requestAnimationFrame(frame); else resolve();
    } requestAnimationFrame(frame); });
    recorder.stop(); stream.getTracks().forEach(track => track.stop()); return result;
  }, { start, seconds });
  await fs.writeFile(new URL(file, directory), Buffer.from(bytes));
}
try {
  for (const size of [{name:'desktop',width:1440,height:900,dpr:1.5},{name:'mobile',width:390,height:844,dpr:3},{name:'landscape',width:844,height:390,dpr:1.5}]) {
    const context = await browser.newContext({ viewport:{width:size.width,height:size.height}, deviceScaleFactor:size.dpr, isMobile:size.name==='mobile', hasTouch:size.name==='mobile' });
    try {
      const page = await context.newPage();
      page.on('pageerror', error => evidence.messages.push({device:size.name,type:'pageerror',text:error.message}));
      page.on('console', msg => { if (['error','warning'].includes(msg.type())) evidence.messages.push({device:size.name,type:msg.type(),text:msg.text()}); });
      await page.goto(base); await ready(page);
      await page.evaluate(() => window.__STUDY__.quality('balanced'));
      const segments = await page.evaluate(() => window.__STUDY__.snapshot().segments);
      const edge = segments.find(s => s.kind === 'transition'), scene = segments.find(s => s.kind==='scene'&&s.id==='stardust-butterfly');
      const middle = (scene.start+scene.end)/2;
      await capture(page,size.name+'-sky.png',edge.start,3);
      await capture(page,size.name+'-start.png',middle,3);
      await capture(page,size.name+'-stagger.png',middle,5);
      await capture(page,size.name+'-transition.png',(edge.start+edge.end)/2,9);
      await capture(page,size.name+'-main.png',middle,9);
      await capture(page,size.name+'-flight.png',middle,10.5);
      await capture(page,size.name+'-exit.png',1,10.5);
      if (size.name !== 'landscape') {
        await pose(page,middle,3);
        await record(page,size.name+'-motion.webm',3,15);
        evidence.devices.push({ ...size, video:size.name+'-motion.webm', videoStart:3, videoSeconds:15 });
      } else evidence.devices.push({...size});
      await page.evaluate(() => window.__STUDY__.freezeTime(undefined));
      // Let the real shared clock reach the full cohort before measuring.
      await page.waitForTimeout(9500);
      const performance = await page.evaluate(async () => {
        const gaps=[], end=window.performance.now()+5000; let last=0, draws=window.__STUDY__.snapshot().renderer.draws;
        await new Promise(resolve => { function frame(now) {
          const next=window.__STUDY__.snapshot().renderer.draws;
          if (next!==draws) { if (last) gaps.push(now-last); last=now; draws=next; }
          if (now<end) requestAnimationFrame(frame); else resolve();
        } requestAnimationFrame(frame); });
        gaps.sort((a,b)=>a-b);
        return {seconds:5,samples:gaps.length,p50:gaps[Math.floor(gaps.length*.5)],p95:gaps[Math.floor(gaps.length*.95)],snapshot:window.__STUDY__.snapshot()};
      });
      Object.assign(evidence.devices.at(-1),performance);
    } finally { await context.close(); }
  }
  const reduced = await browser.newContext({ viewport:{width:390,height:844}, deviceScaleFactor:3, isMobile:true, hasTouch:true, reducedMotion:'reduce' });
  try {
    const page=await reduced.newPage(); await page.goto(new URL('#scene=stardust-butterfly',base).href); await ready(page);
    await page.locator('#canvas-host canvas').screenshot({path:new URL('reduced-motion.png',directory).pathname,scale:'css'});
    evidence.reduced=await page.evaluate(()=>window.__STUDY__.snapshot());
  } finally { await reduced.close(); }
  if (previous) {
    evidence.visualConfirmation = { compared: evidence.captures.length, identical: evidence.captures.filter(c => previous.captures.find(p => p.file === c.file)?.sha256 === c.sha256).length, note: 'Fixed-time screenshots compared against the previous capture.' };
    if (evidence.visualConfirmation.identical !== evidence.visualConfirmation.compared) throw Error('Visual confirmation differs from the inspected captures');
  }
  await fs.writeFile(new URL('state.json',directory),JSON.stringify(evidence,null,2)+'\n');
  console.log(JSON.stringify({captures:evidence.captures.length,devices:evidence.devices.map(d=>({name:d.name,p95:d.p95,surfaces:d.snapshot.renderer.surfaces})),messages:evidence.messages},null,2));
} finally { await browser.close(); }
