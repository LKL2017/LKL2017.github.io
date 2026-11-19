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

test('reduced motion has outer arms already visible on its frozen first frame',async({browser,baseURL})=>{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  try {
    const page=await context.newPage();await page.goto(baseURL!);
    await page.waitForFunction(()=>((window.__STUDY__?.snapshot().renderer as {draws?:number}|undefined)?.draws??0)>0);
    const snapshot=await page.evaluate(()=>window.__STUDY__!.snapshot());
    expect(snapshot.ambientTime).toBe(0);expect(snapshot.paused).toBe(true);
    expect((await pose(page,0)).outer).toBeGreaterThan(100);
  }finally{await context.close();}
});
