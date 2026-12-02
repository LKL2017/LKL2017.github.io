import 'pixi.js/gif';
import { Assets, Texture } from 'pixi.js';
import type { GifSource } from 'pixi.js/gif';
import type {
  AfterimageAction,
  AfterimageAtlas,
  AssetManifest,
  BasicEffectsAtlas,
  ChairMetaData,
  CombatItemsAtlas,
  ItemCategory,
  ItemMetaData,
  MapData,
  MapTilesMeta,
  MobMetaData,
  NpcMetaData,
  PetMetaData,
  PortalAnimAtlas,
  SkillEffectsAtlas,
  SkinData,
  UiAtlas,
  WorldMapAtlas,
} from '../types/assets';

const ASSETS_BASE = '/assets';

export function resolveAssetUrl(relPath: string): string {
  if (!relPath) return '';
  if (relPath.startsWith('http://') || relPath.startsWith('https://') || relPath.startsWith('data:')) {
    return relPath;
  }
  const clean = relPath.replace(/^\/+/, '');
  if (clean.startsWith('assets/')) return `/${clean}`;
  return `${ASSETS_BASE}/${clean}`;
}

/**
 * Resolves a frame file path relative to its owning JSON file's directory if needed.
 */
export function resolveRelativeToJson(jsonRelPath: string, filePath: string): string {
  if (!filePath) return '';
  if (filePath.startsWith('data:') || filePath.startsWith('/') || filePath.startsWith('http')) {
    return filePath;
  }
  if (
    filePath.startsWith('items/') ||
    filePath.startsWith('character/') ||
    filePath.startsWith('chairs/') ||
    filePath.startsWith('maps/') ||
    filePath.startsWith('mobs/') ||
    filePath.startsWith('npcs/') ||
    filePath.startsWith('pets/') ||
    filePath.startsWith('ui/') ||
    filePath.startsWith('audio/')
  ) {
    return resolveAssetUrl(filePath);
  }
  const dir = jsonRelPath.includes('/') ? jsonRelPath.slice(0, jsonRelPath.lastIndexOf('/')) : '';
  return resolveAssetUrl(dir ? `${dir}/${filePath}` : filePath);
}

class AssetLoaderService {
  private manifest: AssetManifest | null = null;
  private zmapOrder = new Map<string, number>();
  private afterimageAtlas: AfterimageAtlas | null = null;
  private basicEffects: BasicEffectsAtlas | null = null;
  private portalAnim: PortalAnimAtlas | null = null;
  private combatItems: CombatItemsAtlas | null = null;
  private skillEffects: SkillEffectsAtlas | null = null;
  private uiAtlas: UiAtlas | null = null;
  private worldMapAtlas: WorldMapAtlas | null = null;
  private jsonCache = new Map<string, unknown>();
  private pendingJson = new Map<string, Promise<unknown>>();
  private textureCache = new Map<string, Texture>();
  private textureLastUsed = new Map<string, number>();
  private textureUseSeq = 0;
  private pendingTexture = new Map<string, Promise<Texture | null>>();
  private worldMapPromise: Promise<WorldMapAtlas | null> | null = null;
  private gifCache = new Map<string, GifSource>();
  private pendingGif = new Map<string, Promise<GifSource | null>>();
  private mapTextureGroups = new Map<number, Set<string>>();
  private retainedMapOrder: number[] = [];

  // Lookup maps from manifest
  private itemPathById = new Map<number, string>();
  private chairPathById = new Map<number, string>();
  private skinPathById = new Map<number, string>();
  private mobPathById = new Map<number, string>();
  private npcPathById = new Map<number, string>();
  private petPathById = new Map<number, string>();

  async loadManifest(): Promise<AssetManifest> {
    if (this.manifest) return this.manifest;
    const data = await this.fetchJson<AssetManifest>('manifest.json');
    this.manifest = data;

    // Index lookup tables
    this.itemPathById.clear();
    for (const cat of Object.keys(data.items) as ItemCategory[]) {
      for (const entry of data.items[cat] ?? []) {
        this.itemPathById.set(entry.id, entry.metaPath);
      }
    }
    this.chairPathById.clear();
    for (const c of data.chairs ?? []) {
      this.chairPathById.set(c.id, c.metaPath);
    }
    this.skinPathById.clear();
    for (const sk of data.skins ?? []) {
      this.skinPathById.set(sk.id, sk.dataPath);
    }
    this.mobPathById.clear();
    for (const mob of data.mobs ?? []) {
      this.mobPathById.set(mob.id, mob.metaPath);
    }
    this.npcPathById.clear();
    for (const npc of data.npcs ?? []) {
      this.npcPathById.set(npc.id, npc.metaPath);
    }
    this.petPathById.clear();
    for (const pet of data.pets ?? []) {
      this.petPathById.set(pet.id, pet.metaPath);
    }

    // Load zmap.json for authentic paper-doll layer sorting
    try {
      const zmap = await this.fetchJson<string[]>(data.zmap || 'zmap.json');
      this.zmapOrder.clear();
      // In maplestory.io zmap.json, entries are already ordered bottom-to-top:
      // e.g. backHair (61) < body (74) < pants (79) < mailChest (84) < arm (99) < head (105) < face (108) < hair (116) < cap (117) < hairOverHead (120).
      zmap.forEach((name, idx) => {
        this.zmapOrder.set(name, idx + 1);
      });
    } catch {
      // Fallback order if zmap is missing
      const fallback = [
        'backHair',
        'capeBelowBody',
        'body',
        'shoes',
        'pants',
        'coat',
        'longcoat',
        'head',
        'face',
        'hair',
        'hairOverHead',
        'cap',
        'arm',
        'weapon',
        'handOverHair',
      ];
      fallback.forEach((name, idx) => this.zmapOrder.set(name, idx + 1));
    }

    // Load authentic weapon slash afterimages & P0 visual atlases in parallel
    await Promise.all([
      data.afterimages
        ? this.fetchJson<AfterimageAtlas>(data.afterimages)
            .then((res) => {
              this.afterimageAtlas = res;
            })
            .catch(() => {
              this.afterimageAtlas = null;
            })
        : Promise.resolve(),
      data.effects
        ? this.fetchJson<BasicEffectsAtlas>(data.effects)
            .then((res) => {
              this.basicEffects = res;
            })
            .catch(() => {
              this.basicEffects = null;
            })
        : Promise.resolve(),
      data.portal
        ? this.fetchJson<PortalAnimAtlas>(data.portal)
            .then((res) => {
              this.portalAnim = res;
            })
            .catch(() => {
              this.portalAnim = null;
            })
        : Promise.resolve(),
      data.combatItems
        ? this.fetchJson<CombatItemsAtlas>(data.combatItems)
            .then((res) => {
              this.combatItems = res;
            })
            .catch(() => {
              this.combatItems = null;
            })
        : Promise.resolve(),
      data.skills
        ? this.fetchJson<SkillEffectsAtlas>(data.skills)
            .then((res) => {
              this.skillEffects = res;
            })
            .catch(() => {
              this.skillEffects = null;
            })
        : Promise.resolve(),
      data.ui
        ? this.fetchJson<UiAtlas>(data.ui)
            .then((res) => {
              this.uiAtlas = res;
            })
            .catch(() => {
              this.uiAtlas = null;
            })
        : Promise.resolve(),
    ]);

    return data;
  }

  getBasicEffects(): BasicEffectsAtlas | null {
    return this.basicEffects;
  }

  getPortalAnim(): PortalAnimAtlas | null {
    return this.portalAnim;
  }

  getCombatItems(): CombatItemsAtlas | null {
    return this.combatItems;
  }

  getSkillEffects(): SkillEffectsAtlas | null {
    return this.skillEffects;
  }

  getUiAtlas(): UiAtlas | null {
    return this.uiAtlas;
  }

  getWorldMapAtlas(): WorldMapAtlas | null {
    return this.worldMapAtlas;
  }

  async ensureWorldMapAtlas(): Promise<WorldMapAtlas | null> {
    if (this.worldMapAtlas) return this.worldMapAtlas;
    const relPath = this.manifest?.worldMaps;
    if (!relPath) return null;
    if (this.worldMapPromise) return this.worldMapPromise;
    this.worldMapPromise = this.fetchJson<WorldMapAtlas>(relPath)
      .then((res) => {
        this.worldMapAtlas = res;
        this.worldMapPromise = null;
        return res;
      })
      .catch(() => {
        this.worldMapPromise = null;
        return null;
      });
    return this.worldMapPromise;
  }

  getAfterimageAction(afterImageType: string | null | undefined, action: string): AfterimageAction | null {
    if (!afterImageType || !this.afterimageAtlas?.types) return null;
    const direct = this.afterimageAtlas.types[afterImageType]?.[action];
    if (direct) return direct;
    // Graceful fallback across equivalent weapon afterimage families
    const fallbacks: Record<string, string[]> = {
      swordOL: ['swordOS', 'mace'],
      swordOS: ['swordOL', 'mace'],
      swordTL: ['swordTS', 'swordOL'],
      swordTS: ['swordTL', 'swordOL'],
      axe: ['swordOL', 'swordTS', 'mace'],
      mace: ['swordOS', 'swordOL'],
      spear: ['swordTS', 'swordOL'],
      poleArm: ['swordTS', 'swordOL'],
      crossBow: ['bow'],
      barehands: ['swordOS'],
    };
    for (const alt of fallbacks[afterImageType] ?? []) {
      const found = this.afterimageAtlas.types[alt]?.[action];
      if (found) return found;
    }
    return null;
  }

  getManifest(): AssetManifest | null {
    return this.manifest;
  }

  getZOrder(zName?: string): number {
    if (!zName) return 50;
    const found = this.zmapOrder.get(zName);
    if (found !== undefined) return found;
    return 50;
  }

  async fetchJson<T>(relPath: string): Promise<T> {
    const url = resolveAssetUrl(relPath);
    if (this.jsonCache.has(url)) return this.jsonCache.get(url) as T;
    const pending = this.pendingJson.get(url);
    if (pending) return pending as Promise<T>;

    const req = fetch(url)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} loading ${url}`);
        }
        const parsed = (await res.json()) as T;
        this.jsonCache.set(url, parsed);
        this.pendingJson.delete(url);
        return parsed;
      })
      .catch((err) => {
        this.pendingJson.delete(url);
        throw err;
      });
    this.pendingJson.set(url, req);
    return req;
  }

  async loadTexture(urlOrRelPath: string): Promise<Texture | null> {
    const url = resolveAssetUrl(urlOrRelPath);
    if (!url) return null;
    const cached = this.textureCache.get(url);
    if (cached && !cached.destroyed && cached.width > 0) {
      this.textureLastUsed.set(url, ++this.textureUseSeq);
      return cached;
    }
    if (cached) {
      this.textureCache.delete(url);
      this.textureLastUsed.delete(url);
    }
    const pending = this.pendingTexture.get(url);
    if (pending) return pending;

    const req = Assets.load<Texture>({
      src: url,
      data: { scaleMode: 'nearest' },
    })
      .then((tex) => {
        if (tex && !tex.destroyed && tex.width > 0) {
          this.textureCache.set(url, tex);
          this.textureLastUsed.set(url, ++this.textureUseSeq);
          this.pendingTexture.delete(url);
          return tex;
        }
        this.pendingTexture.delete(url);
        return null;
      })
      .catch(() => {
        this.pendingTexture.delete(url);
        return null;
      });
    this.pendingTexture.set(url, req);
    return req;
  }

  async loadGif(urlOrRelPath: string): Promise<GifSource | null> {
    const url = resolveAssetUrl(urlOrRelPath);
    if (!url) return null;
    const cached = this.gifCache.get(url);
    if (cached) return cached;
    const pending = this.pendingGif.get(url);
    if (pending) return pending;

    const req = Assets.load<GifSource>({
      src: url,
      data: { scaleMode: 'nearest' },
    })
      .then((src) => {
        if (src) this.gifCache.set(url, src);
        this.pendingGif.delete(url);
        return src ?? null;
      })
      .catch(() => {
        this.pendingGif.delete(url);
        return null;
      });
    this.pendingGif.set(url, req);
    return req;
  }

  async loadMapData(mapId: number): Promise<{ data: MapData; texture: Texture | null } | null> {
    const entry = this.manifest?.maps.find((m) => m.id === mapId);
    if (!entry) return null;
    const [data, texture] = await Promise.all([
      this.fetchJson<MapData>(entry.dataPath),
      this.loadTexture(entry.imagePath),
    ]);
    return { data, texture };
  }

  async loadMapDataOnly(mapId: number): Promise<MapData | null> {
    const entry = this.manifest?.maps.find((m) => m.id === mapId);
    if (!entry) return null;
    try {
      return await this.fetchJson<MapData>(entry.dataPath);
    } catch {
      return null;
    }
  }

  async loadMapTilesMeta(mapId: number): Promise<MapTilesMeta | null> {
    const entry = this.manifest?.maps.find((m) => m.id === mapId);
    if (!entry?.tilesPath) return null;
    try {
      return await this.fetchJson<MapTilesMeta>(entry.tilesPath);
    } catch {
      return null;
    }
  }

  async loadSkin(skinId: number): Promise<{ data: SkinData; basePath: string } | null> {
    const path = this.skinPathById.get(skinId);
    if (!path) return null;
    try {
      const data = await this.fetchJson<SkinData>(path);
      return { data, basePath: path };
    } catch {
      return null;
    }
  }

  async loadItemMeta(itemId: number): Promise<{ data: ItemMetaData; basePath: string } | null> {
    const path = this.itemPathById.get(itemId);
    if (!path) return null;
    try {
      const data = await this.fetchJson<ItemMetaData>(path);
      return { data, basePath: path };
    } catch {
      return null;
    }
  }

  async loadChairMeta(chairId: number): Promise<{ data: ChairMetaData; basePath: string } | null> {
    const path = this.chairPathById.get(chairId);
    if (!path) return null;
    try {
      const data = await this.fetchJson<ChairMetaData>(path);
      return { data, basePath: path };
    } catch {
      return null;
    }
  }

  async loadMobMeta(mobId: number): Promise<{ data: MobMetaData; basePath: string } | null> {
    const path = this.mobPathById.get(mobId);
    if (!path) return null;
    try {
      const data = await this.fetchJson<MobMetaData>(path);
      return { data, basePath: path };
    } catch {
      return null;
    }
  }

  async loadNpcMeta(npcId: number): Promise<{ data: NpcMetaData; basePath: string } | null> {
    const path = this.npcPathById.get(npcId);
    if (!path) return null;
    try {
      const data = await this.fetchJson<NpcMetaData>(path);
      return { data, basePath: path };
    } catch {
      return null;
    }
  }

  async loadPetMeta(petId: number): Promise<{ data: PetMetaData; basePath: string } | null> {
    const path = this.petPathById.get(petId);
    if (!path) return null;
    try {
      const data = await this.fetchJson<PetMetaData>(path);
      return { data, basePath: path };
    } catch {
      return null;
    }
  }

  hasHairId(hairId: number): boolean {
    return this.itemPathById.has(hairId);
  }

  /**
   * Tracks map-owned textures (map.png & parallax backgrounds) by mapId and evicts
   * older maps beyond `maxRetainedMaps`, preserving any textures still referenced
   * by currently retained maps.
   */
  async registerMapTextures(
    mapId: number,
    relPaths: string[],
    maxRetainedMaps = 2,
  ): Promise<string[]> {
    const urls = new Set(
      relPaths.map((p) => resolveAssetUrl(p)).filter((u) => u.length > 0),
    );
    this.mapTextureGroups.set(mapId, urls);
    this.retainedMapOrder = this.retainedMapOrder.filter((id) => id !== mapId);
    this.retainedMapOrder.push(mapId);

    const evicted: string[] = [];
    while (this.retainedMapOrder.length > maxRetainedMaps) {
      const evictId = this.retainedMapOrder.shift();
      if (evictId === undefined) break;
      const evictUrls = this.mapTextureGroups.get(evictId);
      this.mapTextureGroups.delete(evictId);
      if (!evictUrls) continue;

      const stillNeeded = new Set<string>();
      for (const keepId of this.retainedMapOrder) {
        for (const u of this.mapTextureGroups.get(keepId) ?? []) {
          stillNeeded.add(u);
        }
      }

      for (const url of evictUrls) {
        if (stillNeeded.has(url) || this.pendingTexture.has(url)) continue;
        this.textureCache.delete(url);
        this.textureLastUsed.delete(url);
        evicted.push(url);
      }
    }

    if (evicted.length > 0) {
      await Promise.allSettled(
        evicted.map((url) =>
          Assets.unload(url).catch(() => {
            // Ignore if already unloaded from Pixi Assets cache
          }),
        ),
      );
    }
    return evicted;
  }

  async evictOldItemTextures(
    maxItemTextures: number,
    protectedUrls?: Set<string>,
  ): Promise<string[]> {
    const candidates: { url: string; lastUsed: number }[] = [];
    for (const url of this.textureCache.keys()) {
      if (!/\/(items|chairs|pets)\//i.test(url)) continue;
      if (this.pendingTexture.has(url)) continue;
      if (protectedUrls?.has(url)) continue;
      candidates.push({ url, lastUsed: this.textureLastUsed.get(url) ?? 0 });
    }
    if (candidates.length <= maxItemTextures) return [];
    candidates.sort((a, b) => a.lastUsed - b.lastUsed);
    const toRemoveCount = candidates.length - maxItemTextures;
    const evicted: string[] = [];
    for (let i = 0; i < toRemoveCount; i++) {
      const url = candidates[i].url;
      this.textureCache.delete(url);
      this.textureLastUsed.delete(url);
      evicted.push(url);
    }
    if (evicted.length > 0) {
      await Promise.allSettled(
        evicted.map((url) =>
          Assets.unload(url).catch(() => {
            // Ignore if already unloaded
          }),
        ),
      );
    }
    return evicted;
  }

  getDiagnostics(): {
    textureCount: number;
    gifCount: number;
    jsonCount: number;
    estimatedTextureGpuBytes: number;
    mapTextureUrls: string[];
    mapTileUrls: string[];
    retainedMapIds: number[];
  } {
    let estimatedTextureGpuBytes = 0;
    const mapTextureUrls: string[] = [];
    const mapTileUrls: string[] = [];
    for (const [url, tex] of this.textureCache.entries()) {
      if (tex && !tex.destroyed) {
        estimatedTextureGpuBytes += tex.width * tex.height * 4;
        if (/\/maps\/\d+\/map\.png$/i.test(url)) {
          mapTextureUrls.push(url);
        } else if (/\/maps\/\d+\/tiles\/\d+_\d+\.webp$/i.test(url)) {
          mapTileUrls.push(url);
        }
      }
    }
    return {
      textureCount: this.textureCache.size,
      gifCount: this.gifCache.size,
      jsonCount: this.jsonCache.size,
      estimatedTextureGpuBytes,
      mapTextureUrls,
      mapTileUrls,
      retainedMapIds: [...this.retainedMapOrder],
    };
  }
}

export const assetLoader = new AssetLoaderService();
