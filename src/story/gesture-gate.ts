export const GESTURE_QUIET_MS = 200;

export class GestureGate {
  private playing = false;
  private lastInput = -Infinity;

  accept(now: number): boolean {
    if (this.locked(now)) return false;
    this.playing = true;
    this.lastInput = now;
    return true;
  }

  touch(now: number): void {
    if (this.locked(now)) this.lastInput = now;
  }

  release(now: number): void {
    this.playing = false;
    this.lastInput = now;
  }

  locked(now: number): boolean {
    return this.playing || now - this.lastInput < GESTURE_QUIET_MS;
  }
}
