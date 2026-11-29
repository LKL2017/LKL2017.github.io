import type { Container, Texture } from 'pixi.js';

export type Quality = 'balanced' | 'economy';
export interface Disposable { dispose(): void }
export interface Viewport {
  width: number;
  height: number;
  density: number;
  mobile: boolean;
  pixelBudget: number;
  textureBudget?: number;
}
export interface ImageAsset extends Disposable { texture: Texture; pixels: number }
export interface SceneContext {
  viewport: Viewport;
  seed: number;
  loadImage: (url: string, signal: AbortSignal) => Promise<ImageAsset>;
  createTexture: (data: Uint8Array, width: number, height: number) => ImageAsset;
  /** Register a scene-owned GPU resource. Release is idempotent and guarded against late preparation. */
  own: <T extends Disposable>(resource: T) => T;
  invalidate: () => void;
}
export interface SceneFrame {
  q: number;
  /** Sample the narrative pose from q and reveal. */
  scrollDriven?: boolean;
  /** Incoming shared-element transition; absent means the scene is fully revealed. */
  reveal?: number;
  /** Progress of an outgoing scene that draws during a shared-element transition. */
  departure?: number;
  /** First actual presentation time, retained across seeks and resource reloads. */
  activationTime?: number;
  ambientTime: number;
  deltaSeconds: number;
  seed: number;
  viewport: Viewport;
  quality: Quality;
  reducedMotion?: boolean;
  interaction: { x: number; y: number };
}
export interface Scene {
  readonly view: Container;
  prepare(context: SceneContext, signal: AbortSignal): Promise<void>;
  resize(viewport: Viewport): void;
  sample(frame: SceneFrame): void;
  render(): void;
  reset(reason: 'seek' | 'reenter' | 'resize'): void;
  dispose(): void;
  diagnostics?(): Record<string, unknown>;
}
export interface SceneDefinition {
  id: string;
  title: string;
  /** Poetic handwritten display title; empty string hides the main title and keeps only the subtitle. */
  poemTitle?: string;
  /** Quiet poetic subtitle rendered beneath the handwritten title. */
  poemSubtitle?: string;
  /** Subtle starlight accent color for the caption glow and active constellation star. */
  accent?: string;
  /** Caption placement to avoid hero subjects (defaults to bottom-left). */
  captionPosition?: 'bottom-left' | 'top-left';
  description: string;
  weight: number;
  checkpoint: number;
  seed: number;
  poster: string;
  playback?: 'ambient' | 'progress';
  /** Autoplay duration for a scene sampled by the shared, pausable ambient clock. */
  soloDuration?: number;
  load: () => Promise<{ createScene: () => Scene }>;
}
export interface TransitionDefinition {
  from: string;
  to: string;
  weight: number;
  kind: 'crossfade' | 'hold-outgoing' | 'star-to-butterflies' | 'butterfly-departure' | 'solar-eclipse' | 'solar-uncover' | 'rain-to-sea' | 'sea-to-night';
  timing?: {
    duration: number;
    cues: readonly (readonly [part: 'from' | 'transition' | 'to', progress: number, seconds: number])[];
  };
}
export interface StoryManifest { scenes: readonly SceneDefinition[]; transitions: readonly TransitionDefinition[] }
