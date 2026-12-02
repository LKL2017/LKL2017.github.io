import { resolveAssetUrl } from './AssetLoader';

/**
 * Manages classic MapleStory BGM with smooth crossfade and multi-channel SFX.
 * - Queues BGM until first user gesture (iOS/mobile autoplay compliant).
 * - Skips BGM MP3 downloads while muted; resumes on unmute.
 * - Uses Web Audio API AudioBuffer cache for low-latency, leak-free SFX on mobile.
 */
class AudioManagerService {
  private currentBgm: HTMLAudioElement | null = null;
  private currentBgmUrl = '';
  private bgmVolume = 0.45;
  private sfxVolume = 0.65;
  private muted = false;
  private unlocked = false;
  private pendingBgmUrl: string | null = null;
  private sfxPaths: Record<string, string> = {};
  private lastSfxPlayedAt = new Map<string, number>();
  private fadeTimer: number | null = null;
  private bgmRequestId = 0;
  private fadingFrom: HTMLAudioElement | null = null;

  private audioCtx: AudioContext | null = null;
  private sfxBufferCache = new Map<string, AudioBuffer>();
  private pendingSfxDecode = new Map<string, Promise<AudioBuffer | null>>();

  constructor() {
    if (typeof window !== 'undefined') {
      const unlockHandler = () => {
        this.unlocked = true;
        this.ensureAudioContext();
        if (this.audioCtx && this.audioCtx.state === 'suspended') {
          void this.audioCtx.resume().catch(() => {});
        }
        if (this.pendingBgmUrl && !this.muted) {
          const url = this.pendingBgmUrl;
          this.pendingBgmUrl = null;
          void this.playBgm(url);
        }
        window.removeEventListener('pointerdown', unlockHandler);
        window.removeEventListener('touchend', unlockHandler);
        window.removeEventListener('keydown', unlockHandler);
      };
      window.addEventListener('pointerdown', unlockHandler, { passive: true });
      window.addEventListener('touchend', unlockHandler, { passive: true });
      window.addEventListener('keydown', unlockHandler, { passive: true });
    }
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.audioCtx) return this.audioCtx;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      this.audioCtx = new Ctor();
    } catch {
      this.audioCtx = null;
    }
    return this.audioCtx;
  }

  registerSfxMap(sfxMap?: Record<string, string>): void {
    if (!sfxMap) return;
    this.sfxPaths = { ...sfxMap };
  }

  setVolumes(bgmVolume: number, sfxVolume: number, muted: boolean): void {
    const wasMuted = this.muted;
    this.bgmVolume = bgmVolume;
    this.sfxVolume = sfxVolume;
    this.muted = muted;
    if (this.currentBgm) {
      this.currentBgm.volume = muted ? 0 : bgmVolume;
    }
    if (wasMuted && !muted && this.pendingBgmUrl && this.unlocked) {
      const url = this.pendingBgmUrl;
      this.pendingBgmUrl = null;
      void this.playBgm(url);
    }
  }

  pauseBgm(): void {
    if (this.currentBgm && !this.currentBgm.paused) {
      this.currentBgm.pause();
    }
  }

  resumeBgm(): void {
    if (!this.muted && this.unlocked && this.currentBgm && this.currentBgm.paused) {
      void this.currentBgm.play().catch(() => {});
    }
  }

  async playBgm(relOrFullUrl: string | undefined): Promise<void> {
    if (!relOrFullUrl) return;
    const url = resolveAssetUrl(relOrFullUrl);
    if (url === this.currentBgmUrl && this.currentBgm && !this.currentBgm.paused) {
      this.bgmRequestId++;
      return;
    }

    const reqId = ++this.bgmRequestId;
    if (this.muted || !this.unlocked) {
      this.pendingBgmUrl = url;
      return;
    }

    const prevBgm = this.currentBgm;
    const nextBgm = new Audio(url);
    nextBgm.loop = true;
    nextBgm.volume = 0;

    this.currentBgm = nextBgm;
    this.currentBgmUrl = url;

    try {
      await nextBgm.play();
    } catch {
      if (reqId !== this.bgmRequestId) return;
      this.pendingBgmUrl = url;
      return;
    }

    if (reqId !== this.bgmRequestId) {
      nextBgm.pause();
      nextBgm.src = '';
      return;
    }

    this.crossfade(prevBgm, nextBgm, 700);
  }

  private crossfade(from: HTMLAudioElement | null, to: HTMLAudioElement, durationMs: number): void {
    if (this.fadingFrom && this.fadingFrom !== from && this.fadingFrom !== to) {
      this.fadingFrom.pause();
      this.fadingFrom.src = '';
      this.fadingFrom = null;
    }
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }

    this.fadingFrom = from && from !== to ? from : null;
    const startTime = performance.now();
    const fromStartVol = from ? from.volume : 0;

    this.fadeTimer = window.setInterval(() => {
      const elapsed = performance.now() - startTime;
      const t = Math.min(1, elapsed / durationMs);
      const targetVol = this.muted ? 0 : this.bgmVolume;

      to.volume = targetVol * t;
      if (from) {
        from.volume = Math.max(0, fromStartVol * (1 - t));
      }

      if (t >= 1) {
        if (from) {
          from.pause();
          from.src = '';
        }
        this.fadingFrom = null;
        if (this.fadeTimer !== null) {
          window.clearInterval(this.fadeTimer);
          this.fadeTimer = null;
        }
      }
    }, 30);
  }

  hasSfx(key: string): boolean {
    return Boolean(this.sfxPaths[key]);
  }

  private async loadSfxBuffer(url: string, ctx: AudioContext): Promise<AudioBuffer | null> {
    const cached = this.sfxBufferCache.get(url);
    if (cached) return cached;
    const pending = this.pendingSfxDecode.get(url);
    if (pending) return pending;

    const req = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buf) => ctx.decodeAudioData(buf))
      .then((decoded) => {
        this.sfxBufferCache.set(url, decoded);
        this.pendingSfxDecode.delete(url);
        return decoded;
      })
      .catch(() => {
        this.pendingSfxDecode.delete(url);
        return null;
      });
    this.pendingSfxDecode.set(url, req);
    return req;
  }

  playSfx(
    key: string,
    options?: { minIntervalMs?: number; volumeScale?: number },
  ): void {
    if (this.muted || this.sfxVolume <= 0) return;
    const path = this.sfxPaths[key];
    if (!path) return;
    const minInterval = options?.minIntervalMs ?? 45;
    const now = performance.now();
    const prev = this.lastSfxPlayedAt.get(key) ?? 0;
    if (minInterval > 0 && now - prev < minInterval) return;
    this.lastSfxPlayedAt.set(key, now);

    const url = resolveAssetUrl(path);
    const vol = Math.max(0, Math.min(1, this.sfxVolume * (options?.volumeScale ?? 1)));
    const ctx = this.ensureAudioContext();
    if (ctx && this.unlocked) {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      const cached = this.sfxBufferCache.get(url);
      if (cached) {
        this.playDecodedBuffer(ctx, cached, vol);
        return;
      }
      void this.loadSfxBuffer(url, ctx).then((buf) => {
        if (buf && !this.muted) {
          this.playDecodedBuffer(ctx, buf, vol);
        }
      });
      return;
    }

    try {
      const audio = new Audio(url);
      audio.volume = vol;
      void audio.play().catch(() => {});
    } catch {
      // Ignore
    }
  }

  private playDecodedBuffer(ctx: AudioContext, buffer: AudioBuffer, volume: number): void {
    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = volume;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start();
    } catch {
      // Ignore Web Audio errors
    }
  }
}

export const audioManager = new AudioManagerService();
