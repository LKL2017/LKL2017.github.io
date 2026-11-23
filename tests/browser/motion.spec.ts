import { test, expect, type Page } from '@playwright/test';
import { MORPH_STAR_VERTEX } from '../../src/visuals/galaxy/shaders.ts';

async function sample(page: Page, time: number, q = .9) {
  return page.evaluate(async ({ time, q }) => {
    const api = window.__STUDY__!;
    const before = (api.snapshot().renderer as { draws: number }).draws;
    api.freezeTime(time);
    const first = (api.snapshot().segments as { kind: string; id: string; start: number; end: number }[]).find(s => s.kind === 'scene' && s.id === 'starfield')!;
    api.seek(first.start + q * (first.end - first.start) * .999999);
    await new Promise<void>((resolve) => {
      function wait() {
        if ((api.snapshot().renderer as { draws: number }).draws > before) resolve();
        else requestAnimationFrame(wait);
      }
      requestAnimationFrame(wait);
    });
    const canvas = document.createElement('canvas');
    canvas.width = 80; canvas.height = 50;
    const context = canvas.getContext('2d')!;
    context.drawImage(document.querySelector<HTMLCanvasElement>('#canvas-host canvas')!, 0, 0, 80, 50);
    return [...context.getImageData(0, 0, 80, 50).data];
  }, { time, q });
}
const delta = (a: number[], b: number[]) => a.reduce((sum, value, i) => sum + (i % 4 === 3 ? 0 : Math.abs(value - b[i]!)), 0) / (80 * 50 * 3);

test('outward star flow evolves over thirty seconds and reproduces at fixed time', async ({ page }) => {
  await page.goto('./');
  await page.waitForFunction(() => ((window.__STUDY__?.snapshot().renderer as { draws?: number } | undefined)?.draws ?? 0) > 2);
  await expect(page.locator('#canvas-host')).toHaveCSS('visibility', 'visible');
  const start = await sample(page, 3);
  const evolved = await sample(page, 33);
  // On a black sky, changing star pixels occupy a small fraction of the frame.
  expect(delta(start, evolved)).toBeGreaterThan(.5);
  expect(delta(start, await sample(page, 3))).toBeLessThan(.1);
  expect(delta(evolved, await sample(page, 33, 1))).toBeLessThan(.1);
});

test('steady painting stays on GPU without Canvas 2D copies', async ({ page }) => {
  await page.goto('./');
  await page.waitForFunction(() => ((window.__STUDY__?.snapshot().renderer as { draws?: number } | undefined)?.draws ?? 0) > 2);
  await expect(page.locator('#canvas-host')).toHaveCSS('visibility', 'visible');
  await sample(page, 2);
  const imageCalls = await page.evaluate(async () => {
    const proto = CanvasRenderingContext2D.prototype;
    const original = proto.drawImage;
    let calls = 0;
    proto.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
      calls++;
      return Reflect.apply(original, this, args);
    } as typeof original;
    const before = (window.__STUDY__!.snapshot().renderer as { draws: number }).draws;
    window.__STUDY__!.freezeTime(3);
    await new Promise<void>((resolve) => {
      function wait() {
        if ((window.__STUDY__!.snapshot().renderer as { draws: number }).draws > before) resolve();
        else requestAnimationFrame(wait);
      }
      requestAnimationFrame(wait);
    });
    proto.drawImage = original;
    return calls;
  });
  expect(imageCalls).toBe(0);
});

test('initial backing size obeys the configured DPR on a retina display', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
  const page = await context.newPage();
  await page.goto(baseURL!);
  await page.waitForFunction(() => ((window.__STUDY__?.snapshot().renderer as { draws?: number } | undefined)?.draws ?? 0) > 2);
  const result = await page.evaluate(() => {
    const viewport = window.__STUDY__!.snapshot().viewport as { width: number; height: number; density: number };
    const canvas = document.querySelector<HTMLCanvasElement>('#canvas-host canvas')!;
    return { actual: [canvas.width, canvas.height], expected: [Math.floor(viewport.width * viewport.density), Math.floor(viewport.height * viewport.density)] };
  });
  expect(result.actual).toEqual(result.expected);
  await context.close();
});

test('the sky is black outside the warm nucleus with no animated cloud layer', async ({ page }) => {
  await page.goto('./');
  await page.waitForFunction(() => ((window.__STUDY__?.snapshot().renderer as { draws?: number } | undefined)?.draws ?? 0) > 2);
  await page.evaluate(() => window.__STUDY__!.starfield!.update({ starBrightness: 0 }));
  const initial = await sample(page, 0, .3);
  const changed = await sample(page, 1, .3);
  expect(delta(initial, changed)).toBeGreaterThan(0);
  const edgePixels: number[] = [];
  for (let y = 0; y < 50; y++) for (let x = 0; x < 80; x++) {
      if (x < 8 || x > 71 || y < 5 || y > 44) {
        const i = (y * 80 + x) * 4;
        edgePixels.push(...initial.slice(i, i + 3), ...changed.slice(i, i + 3));
      }
  }
  expect(edgePixels.every(value => value === 0)).toBe(true);
  expect(Math.max(...initial.filter((_, index) => index % 4 !== 3))).toBeGreaterThan(50);
});

test('actual GPU star paths move outward along fixed arms and hide their wrap', async ({ page }) => {
  await page.goto('./');
  const result = await page.evaluate((vertex) => {
    // Capture the production vertex shader's positions and opacity, rather
    // than asserting a CPU copy of the trajectory formulas.
    const gl = document.createElement('canvas').getContext('webgl2')!;
    const shaders: WebGLShader[] = [];
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type)!; shaders.push(shader);
      gl.shaderSource(shader, source); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader)!);
      return shader;
    };
    const program = gl.createProgram()!;
    const vao = gl.createVertexArray()!;
    const feedback = gl.createTransformFeedback()!;
    const buffer = gl.createBuffer()!;
    try {
      gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;\nout vec4 color;\nvoid main(){color=vec4(1.0);}'));
      gl.transformFeedbackVaryings(program, ['gl_Position', 'vColor', 'vCoreTint', 'vTintMask'], gl.INTERLEAVED_ATTRIBS);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program)!);
      gl.useProgram(program); gl.bindVertexArray(vao);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, feedback);
      gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, buffer);
      gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER, 12 * 4, gl.STREAM_READ);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, buffer);
      const attribute = (name: string, value: number[]) => {
        const location = gl.getAttribLocation(program, name);
        if (location >= 0) gl.vertexAttrib4f(location, value[0] ?? 0, value[1] ?? 0, value[2] ?? 0, value[3] ?? 1);
      };
      const uniform = (name: string, value: number) => gl.uniform1f(gl.getUniformLocation(program, name), value);
      const identity = [1,0,0, 0,1,0, 0,0,1];
      for (const name of ['uProjectionMatrix', 'uWorldTransformMatrix', 'uTransformMatrix']) gl.uniformMatrix3fv(gl.getUniformLocation(program, name), false, identity);
      gl.uniform2f(gl.getUniformLocation(program, 'uCenter'), 0, 0);
      for (const name of ['uRadius', 'uFieldRadius', 'uAxisRatio', 'uTwinkleFloor', 'uBrightness', 'uNucleusWarmth', 'uFraction']) uniform(name, 1);
      uniform('uRevealRadius',1.36); uniform('uRibbonWidth',1);
      attribute('aPosition', [0,0]); attribute('aColor', [1,1,1,1]); attribute('aRank', [.5]);
      attribute('aStar', [.25,0,0,-1]);
      gl.enable(gl.RASTERIZER_DISCARD);
      const at = (phase: number, population = 0) => {
        uniform('uFlowPhase', phase); attribute('aPopulation', [population]);
        gl.beginTransformFeedback(gl.POINTS); gl.drawArrays(gl.POINTS, 0, 1); gl.endTransformFeedback();
        const data = new Float32Array(12); gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER, 0, data);
        return { x: data[0]!, y: data[1]!, alpha: data[7]!, color:[...data.slice(8,11)], mask:data[11]! };
      };
      const forward = [0,.02,.10,.35].map(phase => at(phase));
      const opposite = at(0, 1);
      const wrap = [.74999,.75,.75001].map(phase => at(phase));
      at(20.5);
      const rewound=at(0), bulge=[at(0,2),at(.35,2)], field=[at(0,3),at(.35,3)];
      uniform('uRevealRadius',.2); const hidden = at(0);
      uniform('uRevealRadius',1.36); const revealed = at(0);
      uniform('uRibbonEnabled',1);
      for (const [i,color] of [[1,0,0],[0,1,0],[0,0,1],[1,0,1]].entries()) gl.uniform3fv(gl.getUniformLocation(program,`uRibbonColor${i}`),color);
      attribute('aStar',[.25,0,0,1]);
      const packetStart=at(0);
      uniform('uRibbonPhase',.1); const packetMoved=at(.1), colorPassing=at(0);
      const spatial=[.15,.35,.55,.75].map(phase=>{ attribute('aStar',[phase,0,0,1]); return at(0); });
      attribute('aStar',[.25,0,0,-1]); const dustMask=at(0).mask;
      const sources = new Float32Array(20); for (let i=0;i<10;i++) sources[i*2]=-1;
      const sourceUniform=gl.getUniformLocation(program,'uMorphSources[0]');
      gl.uniform1i(gl.getUniformLocation(program,'uMorphCount'),10);
      gl.uniform4fv(sourceUniform,sources);const sourceVisible=at(0);
      sources[0]=0;sources[1]=.5;gl.uniform4fv(sourceUniform,sources);const sourceHalf=at(0);
      sources[1]=1;gl.uniform4fv(sourceUniform,sources);const sourceHidden=at(0);
      sources[0]=1;gl.uniform4fv(sourceUniform,sources);const otherSource=at(0);
      sources.fill(0); sources[0]=-1; sources[2]=0; sources[3]=1;
      gl.uniform1i(gl.getUniformLocation(program,'uMorphCount'),2);
      gl.uniform4fv(sourceUniform,sources);const secondPackedSource=at(0);
      gl.uniform1i(gl.getUniformLocation(program,'uMorphCount'),1);const oddCount=at(0);
      return { forward, opposite, wrap, rewound, bulge, field, hidden, revealed, packetStart, packetMoved, colorPassing, spatial, dustMask,
        sourceVisible,sourceHalf,sourceHidden,otherSource,secondPackedSource,oddCount };
    } finally {
      gl.deleteBuffer(buffer); gl.deleteTransformFeedback(feedback); gl.deleteVertexArray(vao);
      gl.deleteProgram(program); shaders.forEach(shader => gl.deleteShader(shader));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  }, MORPH_STAR_VERTEX);
  const radii = result.forward.map(p => Math.hypot(p.x, p.y));
  for (let i = 1; i < radii.length; i++) {
    expect(radii[i]!).toBeGreaterThan(radii[i - 1]!);
    const previous = result.forward[i - 1]!, next = result.forward[i]!;
    const angularStep = Math.atan2(previous.x * next.y - previous.y * next.x, previous.x * next.x + previous.y * next.y);
    // Logarithmic spirals maintain a fixed pitch while moving outward.
    expect(angularStep / Math.log(radii[i]! / radii[i - 1]!)).toBeCloseTo(1 / .31, 3);
  }
  expect(result.opposite.x).toBeCloseTo(-result.forward[0]!.x, 5);
  expect(result.opposite.y).toBeCloseTo(-result.forward[0]!.y, 5);
  expect(result.wrap.every(p => p.alpha < .00001)).toBe(true);
  expect(result.rewound).toEqual(result.forward[0]);
  expect(result.bulge[0]).toEqual(result.bulge[1]);
  expect(result.field[0]).toEqual(result.field[1]);
  expect(result.hidden.alpha).toBe(0);
  expect(result.revealed.alpha).toBeGreaterThan(.9);
  expect(Math.hypot(result.packetMoved.x,result.packetMoved.y)).toBeGreaterThan(Math.hypot(result.packetStart.x,result.packetStart.y));
  for(let i=0;i<3;i++) expect(result.packetMoved.color[i]!).toBeCloseTo(result.packetStart.color[i]!,5);
  expect(result.colorPassing.color).not.toEqual(result.packetStart.color);
  expect(new Set(result.spatial.map(p=>p.color.join(','))).size).toBe(4);
  expect(result.packetStart.mask).toBe(1);
  expect(result.dustMask).toBe(0);
  expect(result.sourceHalf.alpha).toBeCloseTo(result.sourceVisible.alpha*.5,6);
  expect(result.sourceHidden.alpha).toBe(0);
  expect(result.otherSource).toEqual(result.sourceVisible);
  expect(result.sourceHidden.x).toBe(result.sourceVisible.x);
  expect(result.secondPackedSource).toEqual(result.sourceHidden);
  expect(result.oddCount).toEqual(result.sourceVisible);
});

test('changing flow speed holds the current pose and stopping freezes the stars', async ({ page }) => {
  await page.goto('?mode=solo&scene=starfield');
  await page.waitForFunction(() => ((window.__STUDY__?.snapshot().renderer as { draws?: number } | undefined)?.draws ?? 0) > 2);
  await page.evaluate(() => window.__STUDY__!.starfield!.update({ twinkleSpeed: 0 }));
  const before = await sample(page, 12);
  await page.evaluate(() => window.__STUDY__!.starfield!.update({ flowSpeed: .012 }));
  expect(delta(before, await sample(page, 12))).toBeLessThan(.1);
  const after = await sample(page, 25);
  expect(delta(before, after)).toBeGreaterThan(.2);
  await page.evaluate(() => window.__STUDY__!.starfield!.update({ flowSpeed: 0 }));
  expect(delta(after, await sample(page, 80))).toBeLessThan(.1);
});
