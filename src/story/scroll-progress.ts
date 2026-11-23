export const SCROLL_WINDOW_MS = 200;
export const SCROLL_WINDOW_HEIGHTS = .20;
const MAX_FRAME_MS = 1000 / 30;

export class ScrollProgress {
  private progress = 0;
  private lastFrame: number | undefined;
  private recent: { at: number; distance: number }[] = [];

  reset(progress: number): void {
    this.progress = progress;
    this.lastFrame = undefined;
    this.recent.length = 0;
  }

  advance(target: number, now: number, windowDistance: number): number {
    const elapsed = Math.min(MAX_FRAME_MS, now - (this.lastFrame ?? now));
    this.lastFrame = now;
    if (target === this.progress || elapsed <= 0) return this.progress;

    // Use absolute distance so reversing direction still consumes the same budget.
    while (this.recent[0] && this.recent[0].at <= now - SCROLL_WINDOW_MS) this.recent.shift();
    const spent = this.recent.reduce((sum, entry) => sum + entry.distance, 0);
    const remaining = Math.max(0, windowDistance - spent);
    const step = Math.min(remaining, windowDistance * elapsed / SCROLL_WINDOW_MS);
    const delta = target - this.progress;
    const distance = Math.min(step, Math.abs(delta));
    if (distance > 0) {
      this.recent.push({ at: now, distance });
      this.progress = distance >= Math.abs(delta) ? target : this.progress + Math.sign(delta) * distance;
    }
    return this.progress;
  }
}
