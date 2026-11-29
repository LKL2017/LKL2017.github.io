import type { SceneDefinition } from '../engine/contracts.ts';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'] as const;

/**
 * Toggle visible poetic text (floating captions, star tooltips, and finale label).
 * Disabled for pure textless viewing while keeping all fonts, copy, and styles intact
 * so text can be re-enabled anytime by flipping this flag to true.
 */
export const SHOW_STORY_TEXT = false;

export interface StoryChromeState {
  visible: boolean;
  scene: SceneDefinition;
  transition?: readonly [from: string, to: string];
  reduced: boolean;
  paused: boolean;
}

export interface StoryChromeOptions {
  showText?: boolean;
}

/**
 * Pure-contemplation story chrome:
 * - Permanent ultra-low-opacity 9-star Constellation Rail along the quiet right margin
 * - Ephemeral mist-revealed handwritten scene captions (preserved; gated by SHOW_STORY_TEXT)
 * - Quiet finale loop-back button after Act 9 settles (icon-only when SHOW_STORY_TEXT is false)
 * - Subtle edge-star ripple on boundary scroll/swipe
 */
export function createStoryChrome(
  stage: HTMLElement,
  scenes: readonly SceneDefinition[],
  onSelect: (scene: SceneDefinition) => void,
  onRestart: () => void,
  signal: AbortSignal,
  options: StoryChromeOptions = {},
) {
  const showText = options.showText ?? SHOW_STORY_TEXT;
  // 1. Floating handwritten poetic caption (purely visual; semantic headings stay in DOM).
  const caption = document.createElement('aside');
  caption.className = 'scene-caption';
  caption.setAttribute('aria-hidden', 'true');
  caption.hidden = true;
  const captionIndex = document.createElement('div');
  captionIndex.className = 'scene-caption-index';
  const captionTitle = document.createElement('div');
  captionTitle.className = 'scene-caption-title';
  const captionSub = document.createElement('div');
  captionSub.className = 'scene-caption-sub';
  caption.append(captionIndex, captionTitle, captionSub);

  // 2. Permanent ultra-low-opacity 9-star Constellation Rail.
  const rail = document.createElement('nav');
  rail.className = 'constellation-rail';
  rail.setAttribute('aria-label', '分幕星轨');
  if (!showText) rail.dataset.textHidden = '1';
  rail.hidden = true;

  const thread = document.createElement('span');
  thread.className = 'constellation-thread';
  thread.setAttribute('aria-hidden', 'true');
  rail.append(thread);

  const buttons = scenes.map((scene, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'constellation-star';
    button.dataset.scene = scene.id;
    button.setAttribute('aria-label', `第 ${index + 1} 幕：${scene.title}`);
    const dot = document.createElement('span');
    dot.className = 'constellation-dot';
    dot.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.className = 'constellation-tip';
    label.setAttribute('aria-hidden', 'true');
    const tipText = scene.poemTitle || scene.poemSubtitle || scene.title;
    label.textContent = `${ROMAN[index] ?? index + 1} · ${tipText}`;
    button.append(dot, label);
    button.addEventListener('click', (event) => {
      if (event.detail > 0) button.blur();
      onSelect(scene);
    }, { signal });
    button.addEventListener('pointerenter', () => {
      if (scene.id === currentScene?.id && !inTransition && isVisible) {
        revealCaption(scene, true);
      }
    }, { signal });
    rail.append(button);
    return button;
  });

  // 3. Quiet finale return-to-stars button (appears softly after Act 9 settles).
  const finale = document.createElement('button');
  finale.type = 'button';
  finale.className = 'finale-return';
  if (!showText) finale.dataset.textHidden = '1';
  finale.hidden = true;
  finale.setAttribute('aria-label', '重返星空');
  finale.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 10.5A7 7 0 1 1 7 17.5M5.5 5v5.5H11" /></svg><span>重返星空</span>`;
  finale.addEventListener('click', (event) => {
    if (event.detail > 0) finale.blur();
    onRestart();
  }, { signal });

  stage.append(caption, rail, finale);

  let isVisible = false;
  let isReduced = false;
  let inTransition = false;
  let currentScene: SceneDefinition | undefined;
  let lastSettledId = '';
  let captionShowTimer: number | undefined;
  let captionHideTimer: number | undefined;
  let nextCueTimer: number | undefined;
  let finaleTimer: number | undefined;
  let boundaryTimer: number | undefined;

  function clearTimers() {
    if (captionShowTimer !== undefined) { window.clearTimeout(captionShowTimer); captionShowTimer = undefined; }
    if (captionHideTimer !== undefined) { window.clearTimeout(captionHideTimer); captionHideTimer = undefined; }
    if (nextCueTimer !== undefined) { window.clearTimeout(nextCueTimer); nextCueTimer = undefined; }
    if (finaleTimer !== undefined) { window.clearTimeout(finaleTimer); finaleTimer = undefined; }
  }

  function hideCaption() {
    caption.classList.remove('is-shown');
  }

  function revealCaption(scene: SceneDefinition, brief = false) {
    if (!showText) return;
    if (captionShowTimer !== undefined) { window.clearTimeout(captionShowTimer); captionShowTimer = undefined; }
    if (captionHideTimer !== undefined) { window.clearTimeout(captionHideTimer); captionHideTimer = undefined; }
    const index = scenes.findIndex(s => s.id === scene.id);
    const accent = scene.accent ?? '#d7e7ff';
    caption.style.setProperty('--scene-accent', accent);
    caption.dataset.position = scene.captionPosition ?? 'bottom-left';
    captionIndex.textContent = ROMAN[index] ?? String(index + 1);
    const title = scene.poemTitle ?? '';
    captionTitle.textContent = title;
    captionTitle.hidden = !title;
    const sub = scene.poemSubtitle ?? '';
    captionSub.textContent = sub;
    captionSub.hidden = !sub;
    caption.hidden = false;
    // Force layout flush so opacity/blur transition always plays cleanly on scene change.
    void caption.offsetWidth;
    caption.classList.add('is-shown');
    const holdMs = brief ? 2600 : isReduced ? 4200 : 3400;
    captionHideTimer = window.setTimeout(() => {
      caption.classList.remove('is-shown');
      captionHideTimer = undefined;
    }, holdMs);
  }

  function updateThread(transition?: readonly [from: string, to: string]) {
    if (!transition) {
      thread.classList.remove('is-active');
      return;
    }
    const fromIdx = scenes.findIndex(s => s.id === transition[0]);
    const toIdx = scenes.findIndex(s => s.id === transition[1]);
    if (fromIdx < 0 || toIdx < 0) return;
    const low = Math.min(fromIdx, toIdx);
    const high = Math.max(fromIdx, toIdx);
    const firstBtn = buttons[low]!;
    const secondBtn = buttons[high]!;
    const top = firstBtn.offsetTop + firstBtn.offsetHeight * .5;
    const height = Math.max(0, secondBtn.offsetTop + secondBtn.offsetHeight * .5 - top);
    thread.style.top = `${top}px`;
    thread.style.height = `${height}px`;
    thread.classList.add('is-active');
  }

  function update(state: StoryChromeState) {
    isVisible = state.visible;
    isReduced = state.reduced;
    inTransition = Boolean(state.transition);
    currentScene = state.scene;

    rail.hidden = !state.visible;
    if (!state.visible) {
      clearTimers();
      hideCaption();
      caption.hidden = true;
      finale.hidden = true;
      finale.classList.remove('is-shown');
      lastSettledId = '';
      return;
    }

    const activeIndex = scenes.findIndex(s => s.id === state.scene.id);
    const accent = state.scene.accent ?? '#d7e7ff';
    rail.style.setProperty('--scene-accent', accent);
    rail.toggleAttribute('data-paused', state.paused);
    rail.toggleAttribute('data-transitioning', inTransition);

    buttons.forEach((button, index) => {
      const active = index === activeIndex;
      button.setAttribute('aria-current', active ? 'step' : 'false');
      button.classList.toggle('is-active', active);
      button.classList.toggle('is-visited', index < activeIndex);
      if (inTransition || index !== activeIndex + 1) button.classList.remove('is-next-ready');
    });

    updateThread(state.transition);

    if (inTransition) {
      clearTimers();
      hideCaption();
      finale.classList.remove('is-shown');
      finale.hidden = true;
      lastSettledId = '';
      return;
    }

    if (lastSettledId !== state.scene.id) {
      lastSettledId = state.scene.id;
      clearTimers();
      hideCaption();
      finale.classList.remove('is-shown');
      finale.hidden = true;

      // On Act 1, let the opening pure starlight breathe briefly before whispering the title.
      if (showText) {
        const isOpening = activeIndex === 0;
        const delayMs = state.reduced ? 60 : isOpening ? 1500 : 280;
        captionShowTimer = window.setTimeout(() => {
          if (!inTransition && isVisible && currentScene?.id === state.scene.id) {
            revealCaption(state.scene);
          }
          captionShowTimer = undefined;
        }, delayMs);
      }

      // Gently beckon on the next star after the viewer has lingered ~2.8s.
      const nextBtn = buttons[activeIndex + 1];
      if (nextBtn && !state.reduced) {
        nextCueTimer = window.setTimeout(() => {
          if (!inTransition && isVisible && currentScene?.id === state.scene.id) {
            nextBtn.classList.add('is-next-ready');
          }
          nextCueTimer = undefined;
        }, 2800);
      }

      // On the finale (Act 9), quietly surface the "重返星空" loop-back button after the fawn settles.
      if (activeIndex === scenes.length - 1) {
        const finaleDelay = state.reduced ? 200 : 3800;
        finaleTimer = window.setTimeout(() => {
          if (!inTransition && isVisible && currentScene?.id === state.scene.id) {
            finale.hidden = false;
            void finale.offsetWidth;
            finale.classList.add('is-shown');
          }
          finaleTimer = undefined;
        }, finaleDelay);
      }
    }
  }

  function pulseBoundary(direction: -1 | 1) {
    if (!isVisible) return;
    const edge = direction < 0 ? 'start' : 'end';
    rail.dataset.boundary = edge;
    // Also surface the finale return button immediately if the user tries to scroll past Act 9.
    if (direction > 0 && currentScene?.id === scenes.at(-1)?.id) {
      finale.hidden = false;
      void finale.offsetWidth;
      finale.classList.add('is-shown');
    }
    if (boundaryTimer !== undefined) window.clearTimeout(boundaryTimer);
    boundaryTimer = window.setTimeout(() => {
      delete rail.dataset.boundary;
      boundaryTimer = undefined;
    }, 620);
  }

  signal.addEventListener('abort', () => {
    clearTimers();
    if (boundaryTimer !== undefined) window.clearTimeout(boundaryTimer);
    caption.remove();
    rail.remove();
    finale.remove();
  }, { once: true });

  return { update, pulseBoundary };
}
