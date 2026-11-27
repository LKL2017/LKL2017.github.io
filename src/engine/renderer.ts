// Register scene render pipes before constructing the renderer; lazy scenes load later.
import 'pixi.js/mesh';
import 'pixi.js/graphics';
import 'pixi.js/filters';
import { BufferImageSource, Container, RenderTexture, Sprite, Texture, ImageSource, WebGLRenderer } from 'pixi.js';
import type { ImageAsset, Scene, SceneFrame, Viewport } from './contracts.ts';
import { LatestFrame } from './frame-driver.ts';

export interface RenderLayer { scene: Scene; frame: SceneFrame; opacity: number }
export interface RenderFrame { layers: RenderLayer[]; overlay?: boolean }

/** One GPU context, driven only by the existing GSAP frame driver. */
export class Renderer {
  private gpu: WebGLRenderer;
  private root = new Container({ eventMode: 'none' });
  private composite = new Container({ eventMode: 'none' });
  private buffers: RenderTexture[] = [];
  private surfaces: Sprite[] = [];
  private assets = new Set<ImageAsset>();
  private generated = new Set<ImageAsset>();
  private queue: LatestFrame<RenderFrame>;
  private viewport: Viewport;
  private disposed = false;
  private lost: (event: Event) => void;
  draws = 0;
  private lastDrawAt = 0;
  private lastDrawMs = 0;

  private constructor(gpu: WebGLRenderer, viewport: Viewport, failed: (error: unknown) => void) {
    this.gpu = gpu;
    this.viewport = viewport;
    this.queue = new LatestFrame(async (frame) => this.draw(frame), failed);
    this.lost = (event) => { event.preventDefault(); failed(new Error('WebGL context lost')); };
    gpu.canvas.addEventListener('webglcontextlost', this.lost);
  }
  static async create(host: HTMLElement, viewport: Viewport, failed: (error: unknown) => void): Promise<Renderer> {
    const gpu = new WebGLRenderer();
    try {
      await gpu.init({
        width: viewport.width, height: viewport.height, resolution: viewport.density,
        autoDensity: true, background: '#000000', antialias: false,
        preferWebGLVersion: 2,
        // Also preserves a paused frame for exports and browser visual verification.
        preserveDrawingBuffer: true, clearBeforeRender: true,
      });
      gpu.canvas.style.touchAction = 'none';
      host.append(gpu.canvas);
      return new Renderer(gpu, viewport, failed);
    } catch (error) {
      try { gpu.destroy({ removeView: true }); } catch { /* Initialization may have stopped before systems existed. */ }
      throw error;
    }
  }
  request(frame: RenderFrame): void { this.queue.request(frame); }

  createTexture(data: Uint8Array, width: number, height: number): ImageAsset {
    if (this.disposed) throw new Error('Renderer disposed');
    const texture = new Texture({ source: new BufferImageSource({ resource: data, width, height, format: 'rgba8unorm', alphaMode: 'premultiplied-alpha', scaleMode: 'linear' }) });
    const asset = this.track(texture, this.generated);
    return asset;
  }
  private track(texture: Texture, collection: Set<ImageAsset>): ImageAsset {
    let released = false;
    const asset: ImageAsset = {
      texture, pixels: texture.source.pixelWidth * texture.source.pixelHeight,
      dispose: () => {
        if (released) return;
        released = true;
        collection.delete(asset);
        texture.destroy(true);
      },
    };
    collection.add(asset);
    return asset;
  }
  async loadImage(url: string, signal: AbortSignal): Promise<ImageAsset> {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error('Image request failed: ' + response.status);
    const bitmap = await createImageBitmap(await response.blob());
    if (signal.aborted || this.disposed) { bitmap.close(); signal.throwIfAborted(); throw new Error('Renderer disposed'); }
    const texture = new Texture({ source: new ImageSource({ resource: bitmap }) });
    const asset = this.track(texture, this.assets);
    const release = asset.dispose;
    asset.dispose = () => { release(); bitmap.close(); };
    return asset;
  }
  private releaseBuffers(): void {
    this.composite.removeChildren();
    for (const sprite of this.surfaces) sprite.destroy();
    for (const buffer of this.buffers) buffer.destroy(true);
    this.buffers = []; this.surfaces = [];
  }
  private draw(frame: RenderFrame): void {
    if (this.disposed || !frame.layers.length) return;
    if (frame.layers.length > 2) throw new Error('Only two render layers are supported');
    const started = performance.now();
    const layers = frame.layers;
    for (const layer of layers) { layer.scene.sample(layer.frame); layer.scene.render(); }
    if (layers.length === 1 || frame.overlay) {
      this.releaseBuffers();
      const views = layers.map(layer => layer.scene.view);
      if (this.root.children.length !== views.length || views.some((view, index) => this.root.children[index] !== view)) {
        this.root.removeChildren();
        this.root.addChild(...views);
      }
      this.gpu.render({ container: this.root });
    } else {
      if (!this.buffers.length) {
        for (let i = 0; i < 2; i++) {
          const texture = RenderTexture.create({ width: this.viewport.width, height: this.viewport.height, resolution: this.viewport.density });
          this.buffers.push(texture);
          const sprite = new Sprite(texture);
          this.surfaces.push(sprite); this.composite.addChild(sprite);
        }
      }
      layers.forEach((layer, i) => this.gpu.render({ container: layer.scene.view, target: this.buffers[i], clear: true }));
      // Opaque A plus B at e gives (1-e)A+eB, without a dark midpoint.
      this.surfaces[0]!.alpha = 1;
      this.surfaces[1]!.alpha = layers[1]!.opacity;
      this.root.removeChildren(); this.root.addChild(this.composite);
      this.gpu.render({ container: this.root });
    }
    this.draws++; this.lastDrawAt = performance.now(); this.lastDrawMs = this.lastDrawAt - started;
  }
  resize(viewport: Viewport): void {
    this.viewport = viewport; this.releaseBuffers();
    this.gpu.resize(viewport.width, viewport.height, viewport.density);
  }
  stats() {
    const sum = (items: Set<ImageAsset>) => [...items].reduce((n, asset) => n + asset.pixels, 0);
    const imagePixels = sum(this.assets), generatedPixels = sum(this.generated);
    const backingPixels = this.gpu.canvas.width * this.gpu.canvas.height + this.buffers.reduce((n, buffer) => n + buffer.source.pixelWidth * buffer.source.pixelHeight, 0) + imagePixels + generatedPixels;
    return { backend: 'webgl', draws: this.draws, surfaces: 1 + this.buffers.length + this.assets.size + this.generated.size,
      backingPixels, imagePixels, generatedPixels, pixelBudget: this.viewport.pixelBudget,
      lastDrawAt: this.lastDrawAt, lastDrawMs: this.lastDrawMs };
  }
  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true; await this.queue.dispose();
    this.gpu.canvas.removeEventListener('webglcontextlost', this.lost);
    this.root.removeChildren(); this.releaseBuffers();
    for (const asset of this.assets) asset.dispose();
    for (const asset of this.generated) asset.dispose();
    this.root.destroy(); this.composite.destroy();
    this.gpu.destroy({ removeView: true, releaseGlobalResources: true });
  }
}
