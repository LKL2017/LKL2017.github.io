import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const TILE_SIZE = 1024;
const WEBP_QUALITY = 0.92;
const ASSETS_DIR = resolve(fileURLToPath(new URL('../public/assets', import.meta.url)));
const MANIFEST_PATH = join(ASSETS_DIR, 'manifest.json');

function assertValidWebp(buf, label) {
  if (
    buf.length < 12 ||
    buf.toString('ascii', 0, 4) !== 'RIFF' ||
    buf.toString('ascii', 8, 12) !== 'WEBP'
  ) {
    throw new Error(`Canvas did not produce valid WEBP output for ${label}`);
  }
}

async function run() {
  const manifestRaw = await readFile(MANIFEST_PATH, 'utf8');
  const manifest = JSON.parse(manifestRaw);

  const browser = await chromium.launch({ headless: true, channel: 'chromium' });

  try {
    const page = await browser.newPage();
    await page.setContent('<!doctype html><html><body></body></html>');

    let totalTileCount = 0;
    let totalTileBytes = 0;

    for (const entry of manifest.maps) {
      const tilesDir = join(ASSETS_DIR, 'maps', String(entry.id), 'tiles');
      await rm(tilesDir, { recursive: true, force: true });
      await mkdir(tilesDir, { recursive: true });

      const pngBytes = await readFile(join(ASSETS_DIR, entry.imagePath.replace(/^\/+/, '')));
      const imgDataUrl = `data:image/png;base64,${pngBytes.toString('base64')}`;

      const result = await page.evaluate(
        async ({ imgUrl, tileSize, quality }) => {
          const img = new Image();
          img.src = imgUrl;
          await new Promise((res, rej) => {
            img.onload = () => res();
            img.onerror = () => rej(new Error('Failed to decode map PNG'));
          });

          const width = img.naturalWidth;
          const height = img.naturalHeight;
          const cols = Math.ceil(width / tileSize);
          const rows = Math.ceil(height / tileSize);

          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('2D context unavailable');

          const tiles = [];
          for (let row = 0; row < rows; row++) {
            for (let col = 0; col < cols; col++) {
              const x = col * tileSize;
              const y = row * tileSize;
              const w = Math.min(tileSize, width - x);
              const h = Math.min(tileSize, height - y);
              canvas.width = w;
              canvas.height = h;
              ctx.clearRect(0, 0, w, h);
              ctx.drawImage(img, x, y, w, h, 0, 0, w, h);
              const dataUrl = canvas.toDataURL('image/webp', quality);
              tiles.push({ col, row, x, y, w, h, dataUrl });
            }
          }

          return { width, height, cols, rows, tiles };
        },
        {
          imgUrl: imgDataUrl,
          tileSize: TILE_SIZE,
          quality: WEBP_QUALITY,
        },
      );

      const tileMetas = [];
      let mapBytes = 0;
      for (const tile of result.tiles) {
        const prefix = 'data:image/webp;base64,';
        if (!tile.dataUrl.startsWith(prefix)) {
          throw new Error(`Unexpected WebP data URL prefix for map ${entry.id} (${tile.col}_${tile.row})`);
        }
        const buf = Buffer.from(tile.dataUrl.slice(prefix.length), 'base64');
        assertValidWebp(buf, `maps/${entry.id}/tiles/${tile.col}_${tile.row}.webp`);
        const relFile = `maps/${entry.id}/tiles/${tile.col}_${tile.row}.webp`;
        await writeFile(join(ASSETS_DIR, relFile), buf);
        mapBytes += buf.length;
        totalTileBytes += buf.length;
        totalTileCount++;
        tileMetas.push({
          col: tile.col,
          row: tile.row,
          x: tile.x,
          y: tile.y,
          w: tile.w,
          h: tile.h,
          file: relFile,
        });
      }

      const tilesMeta = {
        tileSize: TILE_SIZE,
        width: result.width,
        height: result.height,
        cols: result.cols,
        rows: result.rows,
        tiles: tileMetas,
      };
      const tilesJsonRel = `maps/${entry.id}/tiles/tiles.json`;
      await writeFile(join(ASSETS_DIR, tilesJsonRel), `${JSON.stringify(tilesMeta, null, 2)}\n`, 'utf8');
      entry.tilesPath = tilesJsonRel;

      console.log(
        `[tile-maps] ${entry.id} (${entry.zhName}): ${result.width}x${result.height} -> ${tileMetas.length} tiles (${(mapBytes / 1024).toFixed(1)} KB)`,
      );
    }

    await writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    console.log(
      `[tile-maps] Done: ${totalTileCount} WebP tiles across ${manifest.maps.length} maps (${(totalTileBytes / 1024).toFixed(1)} KB total)`,
    );
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('[tile-maps] Failed:', err);
  process.exitCode = 1;
});
