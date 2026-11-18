import test from 'node:test';
import assert from 'node:assert/strict';
import { SceneManager } from '../../src/engine/scene-manager.ts';
import { LatestFrame } from '../../src/engine/frame-driver.ts';
import type { ImageAsset, Scene, SceneDefinition, Viewport } from '../../src/engine/contracts.ts';

const viewport: Viewport = { width: 400, height: 800, density: 1, mobile: true, pixelBudget: 4_000_000 };
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
function fixture(id: string, prepare: Scene['prepare'] = async () => {}) {
  let disposed = 0;
  let resized = 0;
  let signal: AbortSignal | undefined;
  const instance: Scene = {
    view: {} as Scene['view'],
    prepare: async (context, nextSignal) => { signal = nextSignal; await prepare(context, nextSignal); },
    resize: () => { resized++; }, sample() {}, render() {}, reset() {}, dispose: () => { disposed++; },
  };
  const definition: SceneDefinition = {
    id, title: id, description: '', weight: 1, checkpoint: 0.5, seed: 1, poster: '',
    load: async () => ({ createScene: () => instance }),
  };
  return { definition, instance, stats: () => ({ disposed, resized, aborted: signal?.aborted }) };
}
test('a late loader from a previous window never creates or reactivates a scene', async () => {
  const late = deferred<{ createScene: () => Scene }>();
  const a = fixture('a');
  const b = fixture('b');
  let creations = 0;
  a.definition.load = () => late.promise;
  const manager = new SceneManager([a.definition, b.definition], viewport, () => {});
  manager.setWindow(['a']);
  manager.setWindow(['b']);
  await settle();
  late.resolve({ createScene: () => { creations++; return a.instance; } });
  await settle();
  assert.equal(creations, 0);
  assert.equal(manager.get('a'), undefined);
  assert.equal(manager.get('b'), b.instance);
  manager.dispose();
});
test('cancels in-flight preparation; repeated release disposes exactly once', async () => {
  const preparation = deferred<void>();
  const a = fixture('a', async () => preparation.promise);
  const manager = new SceneManager([a.definition], viewport, () => {});
  manager.setWindow(['a']);
  await settle();
  manager.setWindow([]);
  assert.equal(a.stats().aborted, true);
  preparation.resolve();
  await settle();
  manager.dispose();
  manager.dispose();
  assert.equal(a.stats().disposed, 1);
  assert.equal(manager.status('a'), 'missing');
});
test('preparation errors are recoverable, latest viewport is used, and capacity is bounded', async () => {
  let fail = true;
  const a = fixture('a', async () => { if (fail) throw new Error('asset unavailable'); });
  const manager = new SceneManager([a.definition], viewport, () => {});
  manager.setWindow(['a']);
  await settle();
  assert.equal(manager.status('a'), 'error');
  fail = false;
  manager.resize({ ...viewport, width: 600 });
  manager.retry();
  await settle();
  assert.equal(manager.status('a'), 'ready');
  assert.ok(a.stats().resized > 0);
  assert.throws(() => manager.setWindow(['a', 'b', 'c']));
  manager.dispose();
});
test('drawing serializes async work and keeps only the latest waiting frame', async () => {
  const first = deferred<void>();
  const seen: number[] = [];
  let failures = 0;
  const queue = new LatestFrame<number>(async (value) => {
    seen.push(value);
    if (value === 1) await first.promise;
  }, () => { failures++; });
  queue.request(1);
  queue.request(2);
  queue.request(3);
  assert.deepEqual(seen, [1]);
  first.resolve();
  await queue.whenIdle();
  assert.deepEqual(seen, [1, 3]);
  assert.equal(failures, 0);
  await queue.dispose();
});
test('disposing during a draw drops queued work and draw errors have a controlled exit', async () => {
  const first = deferred<void>();
  const seen: number[] = [];
  const queue = new LatestFrame<number>(async (value) => { seen.push(value); await first.promise; }, () => {});
  queue.request(1);
  queue.request(2);
  const stopped = queue.dispose();
  first.resolve();
  await stopped;
  queue.request(3);
  assert.deepEqual(seen, [1]);
  let error: unknown;
  const broken = new LatestFrame<number>(async () => { throw new Error('draw failed'); }, (next) => { error = next; });
  broken.request(1);
  await broken.whenIdle();
  assert.ok(error instanceof Error);
  await broken.dispose();
});

test('an image resolving after scene cancellation is released immediately', async () => {
  const loaded = deferred<ImageAsset>();
  let releases = 0;
  const asset: ImageAsset = { texture: {} as ImageAsset['texture'], pixels: 100, dispose() { releases++; } };
  const a = fixture('a', async (context, signal) => { await context.loadImage('late', signal); });
  const manager = new SceneManager([a.definition], viewport, () => {}, () => loaded.promise);
  manager.setWindow(['a']);
  await settle();
  manager.setWindow([]);
  loaded.resolve(asset);
  await settle();
  assert.equal(releases, 1);
  assert.equal(manager.get('a'), undefined);
  manager.dispose();
  assert.equal(releases, 1);
});

test('failed preparation releases acquired images and cancels further asset work', async () => {
  let releases = 0;
  let cancelled = false;
  const asset: ImageAsset = { texture: {} as ImageAsset['texture'], pixels: 100, dispose() { releases++; } };
  const a = fixture('a', async (context, signal) => {
    signal.addEventListener('abort', () => { cancelled = true; });
    await context.loadImage('first', signal);
    throw new Error('Second asset failed');
  });
  const manager = new SceneManager([a.definition], viewport, () => {}, async () => asset);
  manager.setWindow(['a']);
  await settle();
  assert.equal(manager.status('a'), 'error');
  assert.equal(manager.requiresReload(), false);
  assert.equal(cancelled, true);
  assert.equal(releases, 1);
  manager.dispose();
  assert.equal(releases, 1);
});

test('failed procedural preparation releases buffers and rejects stale allocation', async () => {
  let releases = 0;
  let allocate: (() => void) | undefined;
  const a = fixture('clouds', async (context) => {
    context.createTexture(new Uint8Array(1600), 20, 20);
    allocate = () => { context.createTexture(new Uint8Array(1600), 20, 20); };
    throw new Error('Generation interrupted');
  });
  const manager = new SceneManager([a.definition], viewport, () => {}, undefined, {
    createTexture: () => ({ texture: {} as ImageAsset['texture'], pixels: 400, dispose() { releases++; } }),
  });
  manager.setWindow(['clouds']);
  await settle();
  assert.equal(manager.status('clouds'), 'error');
  assert.equal(releases, 1);
  assert.throws(() => allocate!(), /unavailable/);
  manager.dispose();
  assert.equal(releases, 1);
});

test('GPU resource scopes release consumers before textures exactly once', async () => {
  const order: string[] = [];
  let allocate: (() => void) | undefined;
  const a = fixture('gpu', async (context) => {
    context.own({ dispose() { order.push('texture'); } });
    const shader = context.own({ dispose() { order.push('shader'); } });
    allocate = () => { context.own({ dispose() { order.push('late'); } }); };
    shader.dispose(); shader.dispose();
    context.own({ dispose() { order.push('mesh'); } });
  });
  const manager = new SceneManager([a.definition], viewport, () => {});
  manager.setWindow(['gpu']); await settle();
  manager.setWindow([]); manager.dispose();
  assert.deepEqual(order, ['shader', 'mesh', 'texture']);
  assert.throws(() => allocate!(), /unavailable/);
  assert.equal(order.at(-1), 'late');
});
