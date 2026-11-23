import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import type { Segment } from './timeline.ts';
import { clamp } from './timeline.ts';
import { ScrollProgress, SCROLL_WINDOW_HEIGHTS } from './scroll-progress.ts';

gsap.registerPlugin(ScrollTrigger);
ScrollTrigger.config({ ignoreMobileResize: true });

export class StoryController {
  private trigger: ScrollTrigger;
  private travel: number;
  private scrollUnits: number;
  private changed: (progress: number) => void;
  private rail: HTMLElement;
  private stage: HTMLElement;
  private target = 0;
  private progress = 0;
  private seekScroll: number | undefined;
  private throttle = new ScrollProgress();

  constructor(
    rail: HTMLElement,
    stage: HTMLElement,
    segments: readonly Segment[],
    changed: (progress: number) => void,
  ) {
    this.rail = rail;
    this.stage = stage;
    this.changed = changed;
    this.scrollUnits = segments.reduce((sum, segment) => sum + segment.weight, 0) * 1.15;
    this.travel = stage.clientHeight * this.scrollUnits;
    rail.style.setProperty('--travel', Math.round(this.travel) + 'px');
    this.trigger = ScrollTrigger.create({
      id: 'story',
      trigger: rail,
      start: 'top top',
      end: () => '+=' + Math.max(1, rail.offsetHeight - stage.offsetHeight),
      onUpdate: (self) => {
        if (window.scrollY === this.seekScroll) return;
        this.seekScroll = undefined;
        this.target = self.progress;
      },
    });
    this.trigger.refresh();
    this.target = this.trigger.progress;
  }

  advance(now: number, reducedMotion: boolean): void {
    if (reducedMotion) this.throttle.reset(this.target);
    const next = reducedMotion ? this.target : this.throttle.advance(this.target, now, SCROLL_WINDOW_HEIGHTS / this.scrollUnits);
    if (next === this.progress) return;
    this.progress = next;
    this.changed(next);
  }

  seek(progress: number): void {
    const p = clamp(progress);
    this.setNativePosition(p);
    this.progress = p;
    this.throttle.reset(p);
    this.changed(p);
  }

  refresh(resizeTrack: boolean): void {
    const target = this.target;
    if (resizeTrack) {
      this.travel = this.stage.clientHeight * this.scrollUnits;
      this.rail.style.setProperty('--travel', Math.round(this.travel) + 'px');
    }
    this.rail.dataset.stageHeight = String(this.stage.clientHeight);
    this.trigger.refresh();
    if (resizeTrack) this.setNativePosition(target);
  }

  private setNativePosition(progress: number): void {
    window.scrollTo({ top: this.trigger.start + progress * (this.trigger.end - this.trigger.start), behavior: 'instant' });
    // Browsers may round the native position. Keep the requested timeline position until the page moves again.
    this.seekScroll = window.scrollY;
    ScrollTrigger.update();
    this.target = progress;
  }

  dispose(): void {
    this.trigger.kill();
    this.rail.style.removeProperty('--travel');
  }
}
