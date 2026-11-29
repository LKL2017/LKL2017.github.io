import { gsap } from 'gsap';
import { SceneManager } from './engine/scene-manager.ts';
import { Renderer } from './engine/renderer.ts';
import { FrameCadence } from './engine/frame-cadence.ts';
import { measureViewport } from './engine/budget.ts';
import type { Quality, SceneDefinition } from './engine/contracts.ts';
import { StepController } from './story/step-controller.ts';
import { manifest } from './story/manifest.ts';
import { clamp, compileTimeline, resourceWindow, sampleTimeline, sceneProgress } from './story/timeline.ts';
import { createStoryChrome } from './ui/story-chrome.ts';
import { sampleCoreOpening, STARFIELD_UNFOLD_END, storyStarfieldProgress } from './visuals/galaxy/entrance.ts';

const element = <T extends HTMLElement = HTMLElement>(id: string) => {
  const value = document.getElementById(id);
  if (!value) throw new Error('Missing element: ' + id);
  return value as T;
};
const host = element('canvas-host');
const openingSky = element('opening-sky');
const openingCue = element('opening-cue');
const stage = host.parentElement!;
const rail = element('story');
const sceneDescription = element('scene-description');
const storyKeys = element('story-keys');
const status = element('load-status');
const message = element('load-message');
const retry = element<HTMLButtonElement>('retry');
const ambientButton = element<HTMLButtonElement>('ambient-toggle');
const soloPlay = element<HTMLButtonElement>('solo-play');
const soloReplay = element<HTMLButtonElement>('solo-replay');
const soloLink = element<HTMLAnchorElement>('solo-link');
const storyLink = element<HTMLAnchorElement>('story-link');
const previousScene = element<HTMLAnchorElement>('previous-scene');
const nextScene = element<HTMLAnchorElement>('next-scene');
const studyTools = import.meta.env.DEV && import.meta.env.VITE_STUDY_TOOLS === '1';
const studyControls = element('study-controls');
if (studyTools) {
  document.body.dataset.study = '1';
} else {
  studyControls.remove();
  const cleanUrl = location.origin + location.pathname;
  if (location.href !== cleanUrl) history.replaceState(null, '', cleanUrl);
}
const segments = compileTimeline(manifest);
const definitions: readonly SceneDefinition[] = manifest.scenes;
const first = definitions[0]!;
const compositionSurfaces = segments.some(segment => segment.kind === 'transition' && segment.effect === 'crossfade') ? 3 : 1;
const media = window.matchMedia('(prefers-reduced-motion: reduce)');
const initialRoute = studyTools ? readRoute() : undefined;
let solo = initialRoute?.solo ?? false;
let reduced = media.matches;
let paused = reduced;
let quality: Quality = 'balanced';
let selected = initialRoute?.scene ?? first;
let progress = sceneProgress(segments, selected.id);
let soloQ = soloStart(selected);
let renderer: Renderer | undefined;
let controller: StepController | undefined;
let soloTween: gsap.core.Tween | undefined;
let viewport = measureViewport(stage.clientWidth, stage.clientHeight, window.devicePixelRatio, quality, 0, compositionSurfaces);
let dirty = true;
let resizePending = false;
let hidden = document.hidden;
let ambientTime = 0;
let hasPresented = false;
const activationTimes = new Map<string, number>();
let frozenTime: number | undefined;
let lastUi = '';
let lastStatus = '';
let lastOpening: number | undefined;
let failed = false;
let disposed = false;
let initializing: Promise<void> | undefined;
const cadence = new FrameCadence();
let warmupSeconds = 0;
let slowSeconds = 0;
let automaticQuality = true;
const events = new AbortController();
const chrome = createStoryChrome(stage, definitions, selectScene, () => selectScene(first), events.signal);
openingCue.addEventListener('click', () => {
  if (!solo && progress === 0) controller?.step(1);
}, { signal: events.signal });
const manager = new SceneManager(definitions, viewport, () => { dirty = true; resizePending = true; }, (url, signal) => {
  if (!renderer) return Promise.reject(new Error('Renderer is not ready'));
  return renderer.loadImage(url, signal);
}, {
  createTexture: (data, w, h) => {
    if (!renderer) throw new Error('Renderer is not ready');
    return renderer.createTexture(data, w, h);
  },
});

function readRoute(): { solo: boolean; scene: SceneDefinition } | undefined {
  const fragment = new URLSearchParams(location.hash.slice(1));
  const standalone = fragment.get('solo');
  const id = standalone ?? fragment.get('scene');
  if (id === null && location.hash) return undefined;
  return { solo: standalone !== null, scene: definitions.find(scene => scene.id === id) ?? first };
}

function recordStudyScene(id: string): void {
  const hash = '#scene=' + encodeURIComponent(id);
  if (location.hash !== hash) history.replaceState(history.state, '', hash);
}

function soloStart(scene: SceneDefinition): number {
  if (scene === first) return STARFIELD_UNFOLD_END;
  return scene.soloDuration ? Number(reduced) : scene.checkpoint;
}

function showStatus(text: string, canRetry = false): void {
  const key = text + String(canRetry);
  if (key === lastStatus) return;
  lastStatus = key;
  status.hidden = !text;
  message.textContent = text;
  retry.hidden = !canRetry;
}

function drawOpening(q: number) {
  if (q === lastOpening) return;
  lastOpening = q;
  const { dustOpacity, seedLight } = sampleCoreOpening(q);
  openingSky.style.setProperty('--dust-opacity', String(dustOpacity));
  openingSky.style.setProperty('--seed-light', String(seedLight));
  openingSky.hidden = dustOpacity === 0;
}

function updateOpeningCue() {
  if (solo) return;
  const previous = openingSky.dataset.cue;
  if (progress > 0) {
    if (previous !== 'away') openingSky.dataset.cue = 'away';
    return;
  }
  if (previous === 'initial' || previous === 'return') return;
  openingSky.dataset.cue = previous === 'away' ? 'return' : 'initial';
  if (previous !== 'away') return;
  openingCue.style.setProperty('--cue-delay', '350ms');
  // Restart the dots from the tail after the returning stars are visible.
  for (const animation of openingCue.getAnimations({ subtree: true })) {
    if (animation instanceof CSSAnimation) animation.currentTime = 0;
  }
}

function configurePresentation(): void {
  document.body.dataset.presentation = failed ? 'fallback' : solo ? 'solo' : renderer ? 'step' : 'loading';
  if (solo || failed || !renderer) {
    if (controller?.transition) {
      const route = studyTools ? readRoute() : undefined;
      progress = sceneProgress(segments, route?.scene.id ?? controller.transition[0]);
    }
    controller?.dispose();
    controller = undefined;
  } else if (!controller) {
    controller = new StepController(stage, segments, media, (next) => {
      progress = next;
      dirty = true;
    }, studyTools ? recordStudyScene : undefined, (direction) => chrome.pulseBoundary(direction));
    controller.seek(progress);
  }
  storyKeys.hidden = !controller;
  rail.setAttribute('aria-describedby', controller ? 'scene-description story-keys' : 'scene-description');
  if (studyTools) {
    ambientButton.hidden = !renderer || failed;
    soloPlay.hidden = !solo || failed || selected.playback === 'ambient';
    soloReplay.hidden = !solo || failed;
    storyLink.hidden = !solo;
    soloLink.hidden = solo;
  }
  syncChrome(selected);
}

function syncChrome(scene: SceneDefinition): void {
  chrome.update({
    visible: Boolean(renderer) && !solo && !failed && hasPresented,
    scene,
    transition: controller?.transition,
    reduced,
    paused,
  });
}

function updateUi(scene: SceneDefinition, transition: boolean): void {
  const key = scene.id + String(transition) + String(solo) + String(paused) + String(reduced) + String(hasPresented) + String(controller?.transition?.join(':') ?? '');
  if (lastUi === key) return;
  lastUi = key;
  selected = scene;
  rail.setAttribute('aria-label', scene.title);
  if (studyTools) {
    soloLink.href = '#solo=' + scene.id;
    storyLink.href = '#scene=' + scene.id;
    const index = definitions.findIndex(item => item.id === scene.id);
    for (const [link, definition] of [[previousScene, definitions[index - 1]], [nextScene, definitions[index + 1]]] as const) {
      link.hidden = !definition;
      if (definition) link.href = (solo ? '#solo=' : '#scene=') + definition.id;
    }
  }
  sceneDescription.textContent = scene.id === first.id
    ? '静谧的冷色星点。切向下一幕时，星尘凝成暖色星核，双旋臂向外展开。'
    : scene.description;
  syncChrome(scene);
}
function soloLabel(label: string): void { soloPlay.setAttribute('aria-label', label); }
function ambientLabel(): void {
  ambientButton.setAttribute('aria-pressed', String(paused));
  ambientButton.setAttribute('aria-label', paused ? '继续动态' : '暂停动态');
  openingSky.toggleAttribute('data-paused', paused || hidden);
}

function seek(next: number): void {
  soloTween?.kill();
  soloTween = undefined;
  soloLabel('播放本幕');
  manager.reset('seek');
  if (solo) {
    soloQ = clamp(next);
  } else if (controller) {
    controller.seek(next);
  } else {
    progress = clamp(next);
  }
  dirty = true;
}

function selectScene(scene: SceneDefinition): void {
  if (solo || controller?.transition?.[1] === scene.id) return;
  const target = sceneProgress(segments, scene.id);
  if (progress === target && !controller?.transition) return;
  const current = sampleTimeline(segments, progress).scene;
  const distance = definitions.indexOf(scene) - definitions.indexOf(current);
  if (!reduced && (distance === -1 || distance === 1) && controller?.step(distance)) return;
  seek(target);
  if (studyTools) recordStudyScene(scene.id);
  updateUi(scene, false);
}

function followHistory(): void {
  const route = readRoute();
  if (!route) return;
  if (!solo && !route.solo) {
    selectScene(route.scene);
    return;
  }
  if (solo === route.solo && selected === route.scene) return;

  controller?.dispose();
  controller = undefined;
  solo = route.solo;
  seek(solo ? soloStart(route.scene) : sceneProgress(segments, route.scene.id));
  ambientTime = 0;
  activationTimes.clear();
  frozenTime = undefined;
  paused = reduced;
  hasPresented = false;
  host.style.visibility = 'hidden';
  ambientLabel();
  updateUi(route.scene, false);
  configurePresentation();
}
if (studyTools) {
  window.addEventListener('hashchange', followHistory, { signal: events.signal });
  window.addEventListener('popstate', followHistory, { signal: events.signal });
  for (const [link, direction] of [[previousScene, -1], [nextScene, 1]] as const) {
    link.addEventListener('click', (event) => {
      if (!controller || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      controller.step(direction);
    }, { signal: events.signal });
  }
  ambientButton.addEventListener('click', toggleAmbient, { signal: events.signal });
}

function toggleAmbient(): void {
  paused = !paused;
  ambientLabel();
  syncChrome(selected);
  dirty = true;
}
window.addEventListener('keydown', (event) => {
  if (!controller || event.defaultPrevented || event.repeat || event.code !== 'KeyP' ||
      !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  toggleAmbient();
}, { signal: events.signal });
ambientLabel();

function playSolo(replay: boolean): void {
  if (soloTween && !replay) {
    soloTween.paused(!soloTween.paused());
    soloLabel(soloTween.paused() ? '继续播放' : '暂停播放');
    return;
  }
  soloTween?.kill();
  if (replay || soloQ >= 0.999) soloQ = 0;
  const playhead = { q: soloQ };
  soloTween = gsap.to(playhead, {
    q: 1, duration: Math.max(0.1, (1 - soloQ) * 8), ease: 'none',
    onUpdate: () => { soloQ = playhead.q; dirty = true; },
    onComplete: () => { soloTween = undefined; soloLabel('播放本幕'); },
  });
  soloLabel('暂停播放');
}
function replayScene(): void {
  manager.reset('reenter');
  if (selected.playback === 'ambient') {
    if (selected.soloDuration) soloQ = Number(reduced);
    ambientTime = 0;
    activationTimes.clear();
    frozenTime = undefined;
    paused = reduced;
    ambientLabel();
    dirty = true;
    return;
  }
  playSolo(true);
}
if (studyTools) {
  soloPlay.addEventListener('click', () => playSolo(false), { signal: events.signal });
  soloReplay.addEventListener('click', replayScene, { signal: events.signal });
}

document.addEventListener('visibilitychange', () => {
  hidden = document.hidden;
  openingSky.toggleAttribute('data-paused', paused || hidden);
  if (hidden) {
    controller?.setPaused(true);
    if (soloTween && !soloTween.paused()) {
      soloTween.pause();
      soloLabel('继续播放');
    }
  }
  cadence.reset();
  dirty = true;
}, { signal: events.signal });

media.addEventListener('change', () => {
  reduced = media.matches;
  paused = reduced;
  if (solo && selected.soloDuration && reduced) soloQ = 1;
  soloTween?.kill();
  soloTween = undefined;
  soloLabel('播放本幕');
  if (reduced) controller?.finish();
  ambientLabel();
  configurePresentation();
  dirty = true;
}, { signal: events.signal });

const observer = new ResizeObserver(() => { resizePending = true; dirty = true; });
observer.observe(stage);

function failCanvas(error: unknown): void {
  if (failed || disposed) return;
  console.error('Canvas initialization/render failed:', error);
  failed = true;
  host.style.visibility = 'hidden';
  drawOpening(0);
  openingSky.removeAttribute('data-cue');
  document.body.dataset.engine = 'error';
  configurePresentation();
  showStatus('动态画面暂不可用。可使用重新载入按钮重试。', true);
  const previous = renderer;
  renderer = undefined;
  manager.setWindow([]);
  void previous?.dispose();
}

async function initialize(): Promise<void> {
  if (initializing || disposed) return initializing;
  initializing = (async () => {
    failed = false;
    showStatus('');
    try {
      const next = await Renderer.create(host, viewport, failCanvas);
      if (disposed) { await next.dispose(); return; }
      renderer = next;
      document.body.dataset.engine = 'ready';
      configurePresentation();
      dirty = true;
    } catch (error) {
      failCanvas(error);
    } finally {
      initializing = undefined;
    }
  })();
  return initializing;
}
retry.addEventListener('click', () => {
  if (failed) void initialize();
  else if (manager.requiresReload()) location.reload();
  else manager.retry();
}, { signal: events.signal });

function tick(_time: number, deltaMs: number): void {
  if (hidden || disposed || failed) return;
  if (resizePending) {
    resizePending = false;
    const next = measureViewport(stage.clientWidth, stage.clientHeight, window.devicePixelRatio, quality, (renderer?.stats().imagePixels ?? 0) + (renderer?.stats().generatedPixels ?? 0), compositionSurfaces);
    if (next.width !== viewport.width || next.height !== viewport.height || next.density !== viewport.density) {
      viewport = next;
      renderer?.resize(viewport);
      manager.resize(viewport);
    }
  }
  if (!renderer) return;
  const dt = Math.min(Math.max(deltaMs / 1000, 0), 0.05);
  if (!paused && frozenTime === undefined && automaticQuality && quality === 'balanced') {
    warmupSeconds += dt;
    if (warmupSeconds > 3) {
      slowSeconds = deltaMs > 25 ? slowSeconds + dt : Math.max(0, slowSeconds - dt * .5);
      if (slowSeconds > 1.5) {
        quality = 'economy';
        resizePending = true;
        dirty = true;
      }
    }
  }
  const now = performance.now();
  const frameDue = cadence.due(now, quality === 'economy' ? 1000 / 30 : 1000 / 60);
  const sample = sampleTimeline(segments, progress, reduced);
  if (solo && selected.soloDuration && manager.get(selected.id) && hasPresented && !paused && frozenTime === undefined) {
    soloQ = Math.min(1, soloQ + dt / selected.soloDuration);
  }
  const layers = solo ? [{ id: selected.id, q: soloQ, opacity: 1 }] : sample.layers;
  const scene = solo ? selected : sample.scene;
  const transition = controller?.transition;
  const windowIds = solo ? [selected.id] : sample.segment.kind === 'scene' && transition?.includes(scene.id)
    ? transition
    : resourceWindow(segments, sample);
  manager.setWindow(windowIds);
  // Preload the reverse destination while the outgoing scene is still visible.
  if (transition) controller?.setPaused(windowIds.some(id => manager.status(id) === 'loading'));
  updateUi(scene, !solo && sample.segment.kind === 'transition');
  const unavailable = layers.some((layer) => !manager.get(layer.id));
  if (unavailable) {
    host.style.visibility = 'hidden';
    drawOpening(0);
    const hasError = layers.some((layer) => manager.status(layer.id) === 'error');
    showStatus(hasError ? '这幅画面暂未载入，可重试。' : '', hasError);
    dirty = true;
    return;
  }
  if (!renderer) return;
  // Start the ambient clock with the first visible frame.
  if (hasPresented && !paused && frozenTime === undefined) ambientTime += dt;
  // One cadence for ambient and narrative updates. A static scene paints again when dirty.
  if (paused || frozenTime !== undefined) {
    if (!dirty) return;
  } else if (!frameDue) return;
  renderer.request({
    overlay: !solo && sample.overlay,
    layers: layers.map((layer) => {
      const definition = definitions.find((item) => item.id === layer.id)!;
      const time = frozenTime ?? ambientTime;
      if (solo && !activationTimes.has(layer.id)) activationTimes.set(layer.id, time);
      return {
        scene: manager.get(layer.id)!,
        opacity: layer.opacity,
        frame: {
          q: layer.q, reveal: layer.reveal, departure: layer.departure, scrollDriven: !solo,
          activationTime: activationTimes.get(layer.id), ambientTime: time, deltaSeconds: dt,
          seed: definition.seed, viewport, quality, reducedMotion: reduced, interaction: { x: 0, y: 0 },
        },
      };
    }),
  });
  if (renderer.draws > 0) {
    const localOpening = !solo && sample.segment.kind === 'scene' && scene.id === first.id ? sample.local : 1;
    drawOpening(storyStarfieldProgress(localOpening, reduced));
    updateOpeningCue();
    host.style.visibility = 'visible';
    showStatus('');
  }
  if (!hasPresented) {
    hasPresented = true;
    syncChrome(scene);
  }
  dirty = false;
}
gsap.ticker.add(tick);

configurePresentation();
updateUi(selected, false);
void initialize();

if (studyTools) {
  studyControls.hidden = false;
  void Promise.all([
    import('./ui/debug.ts'), import('./visuals/galaxy/settings.ts'), import('./ui/color-lab.ts'),
    import('./styles/debug.css'), import('./styles/color-lab.css'),
  ]).then(([{ installDebug }, { starfieldTuning }, { installColorLab }]) => {
    if (events.signal.aborted) return;
    installColorLab(starfieldTuning, events.signal, replayScene);
    installDebug({
      starfield: starfieldTuning,
      snapshot: () => ({
        mode: solo ? 'solo' : reduced ? 'reduced' : 'story',
        progress, q: solo ? soloQ : sampleTimeline(segments, progress).local,
        ambientTime: frozenTime ?? ambientTime, paused, hidden, quality, viewport,
        activationTimes: Object.fromEntries(activationTimes),
        selected: selected.id, resources: manager.snapshot(), renderer: renderer?.stats(),
        scenes: Object.fromEntries(manager.snapshot().filter(entry => entry.status === 'ready').map(entry => [entry.id, manager.get(entry.id)?.diagnostics?.() ?? {}])),
        segments: segments.map(segment => ({ kind: segment.kind, start: segment.start, end: segment.end, id: segment.kind === 'scene' ? segment.scene.id : segment.to.id })),
        starfieldSettings: starfieldTuning.snapshot(), starfieldStatus: starfieldTuning.status(),
      }),
      seek,
      freezeTime: (value) => { frozenTime = value; dirty = true; },
      quality: (value) => { automaticQuality = false; quality = value; resizePending = true; dirty = true; },
      fail: () => failCanvas(new Error('Development fault injection')),
    }, events.signal);
  });
}

async function dispose(): Promise<void> {
  if (disposed) return;
  disposed = true;
  events.abort();
  observer.disconnect();
  controller?.dispose();
  soloTween?.kill();
  gsap.ticker.remove(tick);
  manager.dispose();
  await renderer?.dispose();
}
if (import.meta.hot) import.meta.hot.dispose(() => { void dispose(); });
window.addEventListener('pagehide', (event) => {
  // BFCache keeps the page alive; visibilitychange already freezes its clock.
  if (!event.persisted) void dispose();
}, { signal: events.signal });
