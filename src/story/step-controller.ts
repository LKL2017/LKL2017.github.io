import { gsap } from 'gsap';
import { GestureGate } from './gesture-gate.ts';
import { clamp, sampleTimeline, sceneProgress, type Segment } from './timeline.ts';
import { stepTiming } from './step-timing.ts';

type Direction = -1 | 1;
const WHEEL_THRESHOLD = 8;
const SWIPE_THRESHOLD = 40;
const SECONDS_PER_WEIGHT = 1.1;
const INTERACTIVE = 'button, a, input, select, textarea, [contenteditable], summary';
const keyDirections: ReadonlyMap<string, Direction> = new Map([
  ['ArrowUp', -1], ['ArrowLeft', -1], ['PageUp', -1],
  ['ArrowDown', 1], ['ArrowRight', 1], ['PageDown', 1], [' ', 1],
]);

export class StepController {
  private events = new AbortController();
  private gate = new GestureGate();
  private tween: gsap.core.Tween | undefined;
  private active: readonly [from: string, to: string] | undefined;
  private touchStart: { x: number; y: number } | undefined;
  private state = { progress: 0 };
  private ids: string[];
  private totalWeight: number;
  private segments: readonly Segment[];
  private motion: MediaQueryList;
  private changed: (progress: number) => void;
  private settled?: (scene: string) => void;
  private boundary?: (direction: Direction) => void;

  constructor(
    stage: HTMLElement,
    segments: readonly Segment[],
    motion: MediaQueryList,
    changed: (progress: number) => void,
    settled?: (scene: string) => void,
    boundary?: (direction: Direction) => void,
  ) {
    this.segments = segments;
    this.motion = motion;
    this.changed = changed;
    this.settled = settled;
    this.boundary = boundary;
    this.ids = segments.flatMap(segment => segment.kind === 'scene' ? [segment.scene.id] : []);
    this.totalWeight = segments.reduce((sum, segment) => sum + segment.weight, 0);
    const { signal } = this.events;

    stage.addEventListener('wheel', (event) => {
      if (event.ctrlKey || event.defaultPrevented) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1;
      const delta = event.deltaY * unit;
      if (!delta || Math.abs(event.deltaX * unit) > Math.abs(delta)) return;
      if (event.cancelable) event.preventDefault();
      const now = performance.now();
      if (this.gate.locked(now)) this.gate.touch(now);
      else if (Math.abs(delta) >= WHEEL_THRESHOLD) this.step(delta > 0 ? 1 : -1);
    }, { passive: false, signal });

    stage.addEventListener('touchstart', (event) => {
      this.touchStart = undefined;
      if (event.touches.length !== 1 || this.gate.locked(performance.now()) ||
          (event.target instanceof Element && event.target.closest(INTERACTIVE))) return;
      const touch = event.touches[0]!;
      this.touchStart = { x: touch.clientX, y: touch.clientY };
    }, { passive: true, signal });
    stage.addEventListener('touchmove', (event) => {
      if (!this.touchStart || event.touches.length !== 1) return;
      if (event.cancelable) event.preventDefault();
      const touch = event.touches[0]!;
      const dx = touch.clientX - this.touchStart.x;
      const dy = touch.clientY - this.touchStart.y;
      if (Math.abs(dy) <= SWIPE_THRESHOLD || Math.abs(dy) <= Math.abs(dx)) return;
      this.touchStart = undefined;
      this.step(dy < 0 ? 1 : -1);
    }, { passive: false, signal });
    const clearTouch = () => { this.touchStart = undefined; };
    stage.addEventListener('touchend', clearTouch, { signal });
    stage.addEventListener('touchcancel', clearTouch, { signal });

    window.addEventListener('keydown', (event) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          (event.target instanceof Element && event.target.closest(INTERACTIVE))) return;
      const direction = keyDirections.get(event.key);
      if (direction === undefined) return;
      event.preventDefault();
      if (!event.repeat) this.step(direction);
    }, { signal });
  }

  get transition(): readonly [from: string, to: string] | undefined {
    return this.active;
  }

  step(direction: Direction): boolean {
    const now = performance.now();
    if (this.gate.locked(now)) return false;
    const start = this.state.progress;
    const from = sampleTimeline(this.segments, start).scene.id;
    const to = this.ids[this.ids.indexOf(from) + direction];
    if (!to) {
      this.boundary?.(direction);
      return false;
    }
    if (!this.gate.accept(now)) return false;
    const end = sceneProgress(this.segments, to);
    const complete = () => {
      this.tween = undefined;
      this.active = undefined;
      this.state.progress = end;
      this.changed(end);
      this.gate.release(performance.now());
      this.settled?.(to);
    };
    if (this.motion.matches) {
      complete();
      return true;
    }
    this.active = [from, to];
    const timing = stepTiming(this.segments, from, to, start);
    const bounded = gsap.utils.clamp(Math.min(start, end), Math.max(start, end));
    this.tween = gsap.to(this.state, {
      progress: end,
      duration: timing?.duration ?? gsap.utils.clamp(1.2, 4, Math.abs(end - start) * this.totalWeight * SECONDS_PER_WEIGHT),
      ease: timing?.ease ?? 'power2.inOut',
      paused: true,
      onUpdate: () => this.changed(bounded(this.state.progress)),
      onComplete: complete,
    });
    this.changed(start);
    return true;
  }

  seek(progress: number): void {
    this.tween?.kill();
    if (this.active) this.gate.release(performance.now());
    this.tween = undefined;
    this.active = undefined;
    this.touchStart = undefined;
    this.state.progress = clamp(progress);
    this.changed(this.state.progress);
  }

  setPaused(paused: boolean): void { this.tween?.paused(paused); }
  finish(): void { this.tween?.progress(1); }

  dispose(): void {
    this.events.abort();
    this.tween?.kill();
  }
}
