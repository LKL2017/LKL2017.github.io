/** Align a single ticker with presentation time; integer ticker deltas and a
 * modulo accumulator can discard otherwise valid 60 Hz display frames. */
export class FrameCadence {
  private nextAt = 0;
  private interval = 0;

  due(now: number, interval: number, force = false): boolean {
    if (interval !== this.interval) {
      this.interval = interval;
      this.nextAt = 0;
    }
    if (!force && now + 1 < this.nextAt) return false;
    this.nextAt = Math.max(this.nextAt + interval, now + interval - 1);
    return true;
  }

  reset(): void { this.nextAt = 0; }
}
