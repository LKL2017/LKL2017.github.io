import type { Disposable, Scene, SceneContext, SceneDefinition, Viewport } from './contracts.ts';

interface Entry {
  definition: SceneDefinition;
  controller: AbortController;
  status: 'loading' | 'ready' | 'error';
  scene?: Scene;
  error?: unknown;
  released: boolean;
  needsReload?: boolean;
  assets: Set<Disposable>;
}

export class SceneManager {
  private entries = new Map<string, Entry>();
  private definitions: Map<string, SceneDefinition>;
  private disposed = false;
  private viewport: Viewport;
  private changed: () => void;
  private loadImage: SceneContext['loadImage'];
  private procedural?: Pick<SceneContext, 'createTexture'>;

  constructor(
    definitions: readonly SceneDefinition[],
    viewport: Viewport,
    changed: () => void,
    loadImage: SceneContext['loadImage'] = async () => { throw new Error('No image loader configured'); },
    procedural?: Pick<SceneContext, 'createTexture'>,
  ) {
    this.viewport = viewport;
    this.changed = changed;
    this.loadImage = loadImage;
    this.procedural = procedural;
    this.definitions = new Map(definitions.map((definition) => [definition.id, definition]));
  }

  setWindow(ids: readonly string[]): void {
    if (this.disposed) return;
    const wanted = new Set(ids);
    if (wanted.size > 2) throw new Error('At most two scenes may be prepared');
    for (const [id, entry] of this.entries) {
      if (!wanted.has(id)) {
        this.entries.delete(id);
        this.release(entry);
      }
    }
    for (const id of wanted) {
      if (this.entries.has(id)) continue;
      const definition = this.definitions.get(id);
      if (!definition) throw new Error('Unknown scene: ' + id);
      const entry: Entry = { definition, controller: new AbortController(), status: 'loading', released: false, assets: new Set() };
      this.entries.set(id, entry);
      void this.prepare(entry);
    }
  }

  private alive(entry: Entry): boolean {
    return !this.disposed && !entry.controller.signal.aborted && this.entries.get(entry.definition.id) === entry;
  }

  private async prepare(entry: Entry): Promise<void> {
    let moduleLoaded = false;
    try {
      const module = await entry.definition.load();
      moduleLoaded = true;
      if (!this.alive(entry)) return;
      entry.scene = module.createScene();
      const context: SceneContext = {
        viewport: this.viewport, seed: entry.definition.seed,
        invalidate: () => { if (this.alive(entry)) this.changed(); },
        own: (resource) => {
          if (!this.alive(entry)) { resource.dispose(); throw new Error('Scene renderer unavailable'); }
          const dispose = resource.dispose.bind(resource);
          let released = false;
          resource.dispose = () => {
            if (released) return;
            released = true;
            entry.assets.delete(resource);
            dispose();
          };
          entry.assets.add(resource);
          return resource;
        },
        createTexture: (data, width, height) => {
          if (!this.alive(entry) || !this.procedural) throw new Error('Scene renderer unavailable');
          const asset = this.procedural.createTexture(data, width, height);
          return context.own(asset);
        },
        loadImage: async (url, signal) => {
          const asset = await this.loadImage(url, signal);
          if (!this.alive(entry)) {
            asset.dispose();
            throw new DOMException('Scene left during image loading', 'AbortError');
          }
          return context.own(asset);
        },
      };
      await entry.scene.prepare(context, entry.controller.signal);
      if (!this.alive(entry)) return;
      entry.scene.resize(this.viewport);
      entry.status = 'ready';
      this.changed();
    } catch (error) {
      if (!this.alive(entry)) return;
      entry.controller.abort();
      // Remove a partially prepared scene, retaining an explicit retryable error.
      entry.scene?.dispose();
      entry.scene = undefined;
      this.releaseAssets(entry);
      entry.error = error;
      entry.needsReload = !moduleLoaded;
      entry.status = 'error';
      this.changed();
    }
  }

  private release(entry: Entry): void {
    if (entry.released) return;
    entry.released = true;
    entry.controller.abort();
    entry.scene?.dispose();
    entry.scene = undefined;
    this.releaseAssets(entry);
  }

  private releaseAssets(entry: Entry): void {
    // Release consumers before their textures (resources are acquired in dependency order).
    for (const asset of [...entry.assets].reverse()) asset.dispose();
    entry.assets.clear();
  }

  get(id: string): Scene | undefined {
    const entry = this.entries.get(id);
    return entry?.status === 'ready' ? entry.scene : undefined;
  }

  status(id: string): 'missing' | 'loading' | 'ready' | 'error' {
    return this.entries.get(id)?.status ?? 'missing';
  }

  retry(): void {
    const ids = [...this.entries.keys()];
    for (const [id, entry] of this.entries) {
      if (entry.status === 'error') {
        this.entries.delete(id);
        this.release(entry);
      }
    }
    this.setWindow(ids);
    this.changed();
  }

  requiresReload(): boolean {
    return [...this.entries.values()].some((entry) => entry.status === 'error' && entry.needsReload);
  }

  resize(viewport: Viewport): void {
    this.viewport = viewport;
    for (const entry of this.entries.values()) {
      if (entry.status === 'ready') {
        entry.scene?.resize(viewport);
        entry.scene?.reset('resize');
      }
    }
  }

  reset(reason: 'seek' | 'reenter'): void {
    for (const entry of this.entries.values()) entry.scene?.reset(reason);
  }

  snapshot(): { id: string; status: string }[] {
    return [...this.entries].map(([id, entry]) => ({ id, status: entry.status }));
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const entry of this.entries.values()) this.release(entry);
    this.entries.clear();
  }
}
