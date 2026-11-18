/** One outstanding draw, at most one replacement waiting. No RAF of its own. */
export class LatestFrame<T> {
  private pending?: T;
  private running = false;
  private disposed = false;
  private idle: Promise<void> = Promise.resolve();
  private draw: (frame: T) => Promise<void>;
  private failed: (error: unknown) => void;

  constructor(draw: (frame: T) => Promise<void>, failed: (error: unknown) => void) {
    this.draw = draw;
    this.failed = failed;
  }

  request(frame: T): void {
    if (this.disposed) return;
    this.pending = frame;
    if (!this.running) this.idle = this.flush();
  }

  private async flush(): Promise<void> {
    this.running = true;
    try {
      while (this.pending !== undefined && !this.disposed) {
        const frame = this.pending;
        this.pending = undefined;
        await this.draw(frame);
      }
    } catch (error) {
      this.pending = undefined;
      this.failed(error);
    } finally {
      this.running = false;
    }
  }

  whenIdle(): Promise<void> { return this.idle; }
  dispose(): Promise<void> {
    this.disposed = true;
    this.pending = undefined;
    return this.idle;
  }
}
