import { Container, Sprite, Texture, TilingSprite } from 'pixi.js';
import type { MapBackgroundLayer as MapBackgroundData } from '../types/assets';
import { assetLoader } from './AssetLoader';

interface PreparedLayer {
  data: MapBackgroundData;
  texture: Texture;
  tileX: boolean;
  tileY: boolean;
  autoX: boolean;
  autoY: boolean;
  stepX: number;
  stepY: number;
  scrollX: number;
  scrollY: number;
  container: Container;
  tilingSprite: TilingSprite | null;
  spritePool: Sprite[];
}

const MAX_SPRITES_PER_LAYER = 256;

function normalizeMod(value: number, mod: number): number {
  if (mod <= 0) return value;
  const r = value % mod;
  return r < 0 ? r + mod : r;
}

/**
 * Renders authentic MapleStory 079 (GMS v83) WZ `back` parallax layers,
 * supporting types 0..7 (static, H/V/HV tiling, H/V auto-scroll),
 * custom cx/cy repeat spacing, horizontal flip, alpha, and `front: 1` overlays.
 */
export class MapBackgroundRenderer {
  readonly backContainer = new Container();
  readonly frontContainer = new Container();

  private layers: PreparedLayer[] = [];
  private loadVersion = 0;

  async load(backgrounds?: MapBackgroundData[]): Promise<void> {
    const version = ++this.loadVersion;
    this.clearDisplay();

    if (!backgrounds || backgrounds.length === 0) return;

    // Preload all unique textures concurrently
    const uniqueFiles = Array.from(new Set(backgrounds.map((b) => b.file).filter(Boolean)));
    const loadedPairs = await Promise.all(
      uniqueFiles.map(async (file) => [file, await assetLoader.loadTexture(file)] as const),
    );
    if (version !== this.loadVersion) return;

    const texByFile = new Map<string, Texture>();
    for (const [file, tex] of loadedPairs) {
      if (tex) texByFile.set(file, tex);
    }

    const sorted = [...backgrounds].sort((a, b) => a.idx - b.idx);
    for (const data of sorted) {
      const texture = texByFile.get(data.file);
      if (!texture || texture.width <= 0 || texture.height <= 0) continue;

      const t = data.type ?? 0;
      const tileX = t === 1 || t === 3 || t === 4 || t === 6;
      const tileY = t === 2 || t === 3 || t === 5 || t === 7;
      const autoX = t === 4 || t === 6;
      const autoY = t === 5 || t === 7;

      const w = texture.width;
      const h = texture.height;
      const stepX = data.cx > 0 ? data.cx : w;
      const stepY = data.cy > 0 ? data.cy : h;
      const alpha = Math.max(0, Math.min(1, (data.a ?? 255) / 255));

      const container = new Container();
      container.alpha = alpha;

      const canUseTilingSprite =
        (tileX || tileY) &&
        !data.f &&
        (!tileX || stepX === w) &&
        (!tileY || stepY === h);

      let tilingSprite: TilingSprite | null = null;
      if (canUseTilingSprite) {
        tilingSprite = new TilingSprite({ texture, width: w, height: h });
        container.addChild(tilingSprite);
      }

      if (data.front) {
        this.frontContainer.addChild(container);
      } else {
        this.backContainer.addChild(container);
      }

      this.layers.push({
        data,
        texture,
        tileX,
        tileY,
        autoX,
        autoY,
        stepX,
        stepY,
        scrollX: 0,
        scrollY: 0,
        container,
        tilingSprite,
        spritePool: [],
      });
    }
  }

  update(
    camWorldX: number,
    camWorldY: number,
    viewW: number,
    viewH: number,
    dt: number,
  ): void {
    if (this.layers.length === 0 || viewW <= 0 || viewH <= 0) return;

    const halfW = viewW / 2;
    const halfH = viewH / 2;

    for (const layer of this.layers) {
      const { data, texture, tileX, tileY, autoX, autoY, stepX, stepY } = layer;
      const w = texture.width;
      const h = texture.height;
      const ox = data.origin?.x ?? 0;
      const oy = data.origin?.y ?? 0;

      // Advance auto-scroll offsets (MapleStory speed: rx * 5 px/sec)
      if (autoX) {
        layer.scrollX = normalizeMod(layer.scrollX + data.rx * 5 * dt, stepX);
      }
      if (autoY) {
        layer.scrollY = normalizeMod(layer.scrollY + data.ry * 5 * dt, stepY);
      }

      // Compute anchor position in screen space
      let baseX: number;
      if (autoX) {
        // Foreground auto-scrolling layers (e.g. Lith Harbor waves) stay world-anchored horizontally
        baseX = halfW + data.x + layer.scrollX + (data.front ? -camWorldX : 0);
      } else {
        baseX = halfW + data.x + camWorldX * (data.rx / 100);
      }

      let baseY: number;
      if (autoY) {
        baseY = halfH + data.y + layer.scrollY + (data.front ? -camWorldY : 0);
      } else {
        baseY = halfH + data.y + camWorldY * (data.ry / 100);
      }

      // Fast path: gapless TilingSprite (handles 1px sky strips in 1 draw call!)
      if (layer.tilingSprite) {
        const ts = layer.tilingSprite;
        if (tileX && tileY) {
          ts.x = 0;
          ts.y = 0;
          ts.width = viewW;
          ts.height = viewH;
          // Classic 800x600 full-screen sky gradients (e.g. Lith Harbor 256x600) would seam vertically on taller viewports;
          // stretch them cleanly across viewport height when fixed (rx=0, ry=0).
          if (data.idx === 0 && data.rx === 0 && data.ry === 0 && h >= 500 && viewH > h) {
            ts.tileScale.set(1, viewH / h);
            ts.tilePosition.set(Math.round(baseX - ox), 0);
          } else {
            ts.tileScale.set(1, 1);
            ts.tilePosition.set(Math.round(baseX - ox), Math.round(baseY - oy));
          }
          ts.visible = true;
        } else if (tileX) {
          const topY = Math.round(baseY - oy);
          if (topY + h < -2 || topY > viewH + 2) {
            ts.visible = false;
          } else {
            ts.x = 0;
            ts.y = topY;
            ts.width = viewW;
            ts.height = h;
            ts.tilePosition.set(Math.round(baseX - ox), 0);
            ts.visible = true;
          }
        } else {
          // tileY only
          const leftX = Math.round(baseX - ox);
          if (leftX + w < -2 || leftX > viewW + 2) {
            ts.visible = false;
          } else {
            ts.x = leftX;
            ts.y = 0;
            ts.width = w;
            ts.height = viewH;
            ts.tilePosition.set(0, Math.round(baseY - oy));
            ts.visible = true;
          }
        }
        continue;
      }

      // General path: pooled Sprites (supports non-tiled, custom cx/cy spacing, and horizontal flip)
      const flipped = Boolean(data.f);
      // Classic 800px full-width horizon haze bands (e.g. Lith Harbor vicportTown/1) were clipped at 800px;
      // stretch horizontally to cover modern widescreen viewports without a hard vertical cutoff.
      const stretchFullWidth =
        !tileX && !tileY && data.rx === 0 && !flipped && w >= 780 && Math.abs(data.x) <= 20 && viewW > w;
      const scaleX = stretchFullWidth ? viewW / w : flipped ? -1 : 1;
      const effW = stretchFullWidth ? viewW : w;
      const effOx = stretchFullWidth ? ox * scaleX : ox;
      const leftOff = flipped ? -(effW - effOx) : -effOx;
      const rightOff = flipped ? effOx : effW - effOx;
      const topOff = -oy;
      const bottomOff = h - oy;

      const kStartX = tileX ? Math.floor((-rightOff - baseX) / stepX) : 0;
      const kEndX = tileX ? Math.ceil((viewW - leftOff - baseX) / stepX) : 0;
      const kStartY = tileY ? Math.floor((-bottomOff - baseY) / stepY) : 0;
      const kEndY = tileY ? Math.ceil((viewH - topOff - baseY) / stepY) : 0;

      let used = 0;
      outer: for (let ky = kStartY; ky <= kEndY; ky++) {
        const py = baseY + ky * stepY;
        if (py + bottomOff < -2 || py + topOff > viewH + 2) continue;

        for (let kx = kStartX; kx <= kEndX; kx++) {
          const px = baseX + kx * stepX;
          if (px + rightOff < -2 || px + leftOff > viewW + 2) continue;

          if (used >= MAX_SPRITES_PER_LAYER) break outer;

          let sprite = layer.spritePool[used];
          if (!sprite) {
            sprite = new Sprite(texture);
            sprite.anchor.set(ox / w, oy / h);
            layer.spritePool.push(sprite);
            layer.container.addChild(sprite);
          }
          sprite.scale.x = scaleX;
          sprite.visible = true;
          sprite.x = Math.round(px);
          sprite.y = Math.round(py);
          used++;
        }
      }

      for (let i = used; i < layer.spritePool.length; i++) {
        layer.spritePool[i].visible = false;
      }
    }
  }

  private clearDisplay(): void {
    for (const layer of this.layers) {
      layer.container.destroy({ children: true, texture: false, textureSource: false });
    }
    this.layers = [];
    this.backContainer.removeChildren();
    this.frontContainer.removeChildren();
  }

  clear(): void {
    this.loadVersion++;
    this.clearDisplay();
  }

  destroy(): void {
    this.clear();
    this.backContainer.destroy({ children: true });
    this.frontContainer.destroy({ children: true });
  }
}
