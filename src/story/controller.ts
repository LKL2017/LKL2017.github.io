import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import type { Segment } from './timeline.ts';
import { clamp } from './timeline.ts';

gsap.registerPlugin(ScrollTrigger);
ScrollTrigger.config({ ignoreMobileResize: true });

export class StoryController {
  private trigger: ScrollTrigger;
  private travel: number;
  private scrollUnits: number;
  private changed: (progress: number) => void;
  private rail: HTMLElement;
  private stage: HTMLElement;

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
      onUpdate: (self) => changed(self.progress),
    });
    this.trigger.refresh();
  }

  seek(progress: number): void {
    const p = clamp(progress);
    window.scrollTo({ top: this.trigger.start + p * (this.trigger.end - this.trigger.start), behavior: 'instant' });
    ScrollTrigger.update();
    this.changed(p);
  }

  refresh(progress: number, resizeTrack: boolean): void {
    if (resizeTrack) {
      this.travel = this.stage.clientHeight * this.scrollUnits;
      this.rail.style.setProperty('--travel', Math.round(this.travel) + 'px');
    }
    this.rail.dataset.stageHeight = String(this.stage.clientHeight);
    this.trigger.refresh();
    this.seek(progress);
  }

  dispose(): void {
    this.trigger.kill();
    this.rail.style.removeProperty('--travel');
  }
}
