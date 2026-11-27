import { test, expect, type Page } from '@playwright/test';

async function pose(page: Page, time: number, q = .5) {
  const before = await page.evaluate(() => (window.__STUDY__!.snapshot().renderer as { draws: number }).draws);
  await page.evaluate(({time,q}) => { window.__STUDY__!.freezeTime(time); window.__STUDY__!.seek(q); },{time,q});
  await expect.poll(() => page.evaluate(() => (window.__STUDY__!.snapshot().renderer as { draws: number }).draws)).toBeGreaterThan(before);
  return page.locator('#canvas-host canvas').evaluate(element => {
    const canvas=element as HTMLCanvasElement, readback=document.createElement('canvas');
    const w=160,h=100; readback.width=w;readback.height=h;
    const ctx=readback.getContext('2d')!;ctx.drawImage(canvas,0,0,w,h);
    const pixels=[...ctx.getImageData(0,0,w,h).data];
    const viewport=window.__STUDY__!.snapshot().viewport as {width:number;height:number;mobile:boolean};
    const settings=window.__STUDY__!.starfield!.snapshot();
    const ratio=Math.cos(settings.inclinationDegrees*Math.PI/180), cx=viewport.width*.5,cy=viewport.height*(viewport.mobile?.48:.51);
    const radius=Math.hypot(cx,Math.max(cy,viewport.height-cy)/ratio)/.95*settings.galaxyScale;
    let inner=0,outer=0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
      const r=Math.hypot((x+.5)/w*viewport.width-cx,((y+.5)/h*viewport.height-cy)/ratio)/radius;
      const i=(y*w+x)*4, light=pixels[i]!+pixels[i+1]!+pixels[i+2]!;
      if(r>.25&&r<.42)inner+=light;
      if(r>.72&&r<.95)outer+=light;
    }
    return {inner,outer,pixels};
  });
}

test('entrance grows from its center, reaches the edge, rewinds and replays without scrolling', async ({ page }) => {
  await page.goto('?mode=solo&scene=starfield');
  await page.waitForFunction(() => ((window.__STUDY__?.snapshot().renderer as { draws?:number }|undefined)?.draws??0)>1);
  await page.evaluate(() => window.__STUDY__!.starfield!.update({twinkleSpeed:0}));
  const start=await pose(page,0), middle=await pose(page,1.4), full=await pose(page,3.2);
  expect(middle.inner).toBeGreaterThan(start.inner);
  expect(middle.outer).toBe(start.outer);
  expect(full.outer).toBeGreaterThan(start.outer*1.5+100);
  expect(await pose(page,1.4,0)).toEqual(middle);
  expect(await pose(page,1.4,1)).toEqual(middle);
  expect(await pose(page,0)).toEqual(start);
  await page.getByRole('button',{name:'重播',exact:true}).click();
  expect(Number((await page.evaluate(()=>window.__STUDY__!.snapshot())).ambientTime)).toBeLessThan(.2);
  await page.getByRole('button',{name:'暂停动态',exact:true}).click();
  const paused=(await page.evaluate(()=>window.__STUDY__!.snapshot())).ambientTime;
  await page.waitForTimeout(150);
  expect((await page.evaluate(()=>window.__STUDY__!.snapshot())).ambientTime).toBe(paused);
});

test('reduced motion switches from still dust to the nucleus and full arms',async({browser,baseURL})=>{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  try {
    const page=await context.newPage();await page.goto(baseURL!);
    await page.waitForFunction(()=>((window.__STUDY__?.snapshot().renderer as {draws?:number}|undefined)?.draws??0)>0);
    const snapshot=await page.evaluate(()=>window.__STUDY__!.snapshot());
    expect(snapshot.ambientTime).toBe(0);expect(snapshot.paused).toBe(true);
    const first = (snapshot.segments as { kind: string; start: number; end: number }[])[0]!;
    const dust = await pose(page, 0, first.start);
    await expect(page.locator('#opening-sky')).toBeVisible();
    await expect(page.locator('.opening-dust i').first()).toHaveCSS('animation-name', 'none');
    await expect(page.locator('.opening-cue i').first()).toHaveCSS('animation-name', 'none');
    const nucleus = await pose(page, 0, first.start + (first.end - first.start) * .3);
    expect(nucleus.inner).toBeGreaterThan(dust.inner);
    await expect(page.locator('#opening-sky')).toBeHidden();
    const full = await pose(page, 0, first.start + (first.end - first.start) * .75);
    expect(full.outer).toBeGreaterThan(nucleus.outer * 1.5 + 100);
    expect(await pose(page, 0, first.start)).toEqual(dust);
  }finally{await context.close();}
});

test('the same animated dust stays onscreen across delayed WebGL startup', async ({ page }) => {
  let releaseScene!: () => void;
  const loadingScene = new Promise<void>(resolve => { releaseScene = resolve; });
  await page.route('**/src/scenes/starfield/index.ts*', async route => {
    await loadingScene;
    await route.continue();
  });
  try {
    await page.goto('./', { waitUntil: 'domcontentloaded' });
    const sky = page.locator('#opening-sky');
    const star = sky.locator('i').first();
    await expect(star).toBeVisible();
    await expect(star).toHaveCSS('animation-name', 'star-breath');
    await expect(page.locator('#canvas-host')).toHaveCSS('visibility', 'hidden');
    await expect(page.locator('#load-status')).toBeHidden();
    const starElement = await star.elementHandle();
    releaseScene();
    await expect(page.locator('#canvas-host')).toHaveCSS('visibility', 'visible');
    expect(await star.evaluate((node, before) => node === before, starElement)).toBe(true);
    await expect(star).toBeVisible();
    await page.getByRole('button', { name: '暂停动态' }).click();
    await expect(star).toHaveCSS('animation-play-state', 'paused');
  } finally { releaseScene(); }
});

test('stars flash at their peak and the dotted cue loops and redraws after a return step', async ({ page }) => {
  await page.goto('./');
  const sky = page.locator('#opening-sky');
  const cue = sky.locator('.opening-cue');
  await expect(sky).toHaveAttribute('data-cue', 'initial');
  const effects = await sky.evaluate(async node => {
    const stars = [...node.querySelectorAll('.opening-highlight')];
    const animations = node.getAnimations({ subtree: true }).filter(animation =>
      animation instanceof CSSAnimation && ['star-highlight', 'star-bloom', 'star-rays'].includes(animation.animationName));
    for (const animation of animations) animation.pause();
    await Promise.all(animations.map(animation => animation.ready));
    const seen = new Set<number>();
    const flashes = stars.map(() => 0);
    const flashing = stars.map(() => false);
    let maximum = 0;
    let peakMatch = true;
    for (let time = 0; time < 8800; time += 40) {
      for (const animation of animations) animation.currentTime = time;
      let lit = 0;
      stars.forEach((star, i) => {
        const rays = Number(getComputedStyle(star, '::after').opacity);
        const isFlashing = rays > .04;
        if (isFlashing && !flashing[i]) flashes[i]!++;
        if (rays > .9 && Number(getComputedStyle(star).opacity) < .98) peakMatch = false;
        flashing[i] = isFlashing;
        if (Number(getComputedStyle(star, '::before').opacity) <= .04) return;
        lit++;
        seen.add(i);
      });
      maximum = Math.max(maximum, lit);
    }
    return { count: seen.size, maximum, flashes, peakMatch };
  });
  expect(effects).toEqual({ count: 4, maximum: 1, flashes: [1, 1, 1, 1], peakMatch: true });
  const cueFrame = (time: number) => cue.evaluate(async (node, millis) => {
    const animations = node.getAnimations({ subtree: true }).filter(animation => animation instanceof CSSAnimation);
    for (const animation of animations) animation.pause();
    await Promise.all(animations.map(animation => animation.ready));
    for (const animation of animations) animation.currentTime = millis;
    const lit = [...node.querySelectorAll('i')].map(point => Number(getComputedStyle(point).opacity) > .2);
    return { first: lit.at(0), last: lit.at(-1), count: lit.filter(Boolean).length };
  }, time);
  expect(await cueFrame(2400)).toEqual({ first: false, last: false, count: 0 });
  expect(await cueFrame(2650)).toMatchObject({ first: true, last: false });
  expect(await cueFrame(3550)).toEqual({ first: true, last: true, count: 27 });
  expect(await cueFrame(8650)).toEqual({ first: false, last: false, count: 0 });
  expect(await cueFrame(9050)).toMatchObject({ first: true, last: false });
  await page.mouse.move(720, 450);
  await page.mouse.wheel(0, 45);
  await expect(sky).toHaveAttribute('data-cue', 'away');
  await expect(cue).toHaveCSS('opacity', '0');
  await expect(page).toHaveURL(/#scene=galaxy$/);
  await page.waitForTimeout(250);
  await page.mouse.wheel(0, -45);
  await expect(sky).toHaveAttribute('data-cue', 'return');
  expect(await cueFrame(100)).toEqual({ first: false, last: false, count: 0 });
  expect(await cueFrame(500)).toMatchObject({ first: true, last: false });
  expect(await cueFrame(1450)).toEqual({ first: true, last: true, count: 27 });
  await expect(cue).toHaveCSS('opacity', '1');
});
