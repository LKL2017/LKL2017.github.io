import { resolveAssetUrl } from './AssetLoader';

/**
 * Manages classic MapleStory BGM with smooth crossfade and multi-channel SFX.
 * Gracefully handles browser autoplay restrictions by queuing BGM until first user gesture.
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
  private fadeTimer: number | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      const unlockHandler = () => {
        this.unlocked = true;
        if (this.pendingBgmUrl) {
          const url = this.pendingBgmUrl;
          this.pendingBgmUrl = null;
          void this.playBgm(url);
        }
        window.removeEventListener('pointerdown', unlockHandler);
        window.removeEventListener('keydown', unlockHandler);
      };
      window.addEventListener('pointerdown', unlockHandler, { passive: true });
      window.addEventListener('keydown', unlockHandler, { passive: true });
    }
  }

  registerSfxMap(sfxMap?: Record<string, string>): void {
    if (!sfxMap) return;
    this.sfxPaths = { ...sfxMap };
  }

  setVolumes(bgmVolume: number, sfxVolume: number, muted: boolean): void {
    this.bgmVolume = bgmVolume;
    this.sfxVolume = sfxVolume;
    this.muted = muted;
    if (this.currentBgm) {
      this.currentBgm.volume = muted ? 0 : bgmVolume;
    }
  }

  async playBgm(relOrFullUrl: string | undefined): Promise<void> {
    if (!relOrFullUrl) return;
    const url = resolveAssetUrl(relOrFullUrl);
    if (url === this.currentBgmUrl && this.currentBgm && !this.currentBgm.paused) {
      return;
    }

    if (!this.unlocked) {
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
      // Autoplay blocked or missing file
      this.pendingBgmUrl = url;
      return;
    }

    this.crossfade(prevBgm, nextBgm, 700);
  }

  private crossfade(from: HTMLAudioElement | null, to: HTMLAudioElement, durationMs: number): void {
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }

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
        if (this.fadeTimer !== null) {
          window.clearInterval(this.fadeTimer);
          this.fadeTimer = null;
        }
      }
    }, 30);
  }

  playSfx(key: string): void {
    if (this.muted || this.sfxVolume <= 0) return;
    const path = this.sfxPaths[key];
    if (!path) return;
    const url = resolveAssetUrl(path);
    try {
      const audio = new Audio(url);
      audio.volume = this.sfxVolume;
      void audio.play().catch(() => {
        // Ignore missing audio or autoplay errors
      });
    } catch {
      // Ignore
    }
  }
}

export const audioManager = new AudioManagerService();
