import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const PORT = 4174;
const BASE_URL = `http://127.0.0.1:${PORT}`;

const MAPS_ORDER = [
  { id: 100000000, label: '射手村' },
  { id: 101000000, label: '魔法密林' },
  { id: 104000000, label: '明珠港' },
  { id: 200000000, label: '天空之城' },
  { id: 220000000, label: '玩具城' },
  { id: 104040000, label: '射手村训练场 I' },
  { id: 104010001, label: '猪的海岸' },
];

function classifyAssetUrl(urlStr) {
  const u = new URL(urlStr);
  const p = u.pathname;
  if (!p.startsWith('/assets/')) return 'app';
  const rest = p.slice('/assets/'.length);
  const first = rest.split('/')[0];
  if (['maps', 'items', 'character', 'effects', 'npcs', 'pets', 'chairs', 'ui', 'audio', 'mobs'].includes(first)) {
    return first;
  }
  return 'meta';
}

async function waitForServer(url, timeoutMs = 20_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Preview server did not start within ${timeoutMs}ms`);
}

function formatMb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function runMeasurement() {
  const phaseArg = process.argv.find((a) => a.startsWith('--phase='))?.split('=')[1]
    ?? (process.argv.includes('--phase') ? process.argv[process.argv.indexOf('--phase') + 1] : 'snapshot');

  const server = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
    stdio: 'ignore',
    detached: false,
  });

  try {
    await waitForServer(BASE_URL);
    const browser = await chromium.launch({
      channel: 'chromium',
      headless: true,
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
      ],
    });

    try {
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send('Performance.enable');

      let totalRequests = 0;
      let totalBytes = 0;
      const byCategory = {};
      let trackingColdBoot = true;

      page.on('response', async (res) => {
        if (!trackingColdBoot) return;
        totalRequests += 1;
        const cat = classifyAssetUrl(res.url());
        byCategory[cat] = (byCategory[cat] ?? 0) + 1;
        const lenHeader = res.headers()['content-length'];
        if (lenHeader) {
          totalBytes += Number(lenHeader) || 0;
        } else {
          try {
            const buf = await res.body();
            totalBytes += buf.byteLength;
          } catch {
            // ignore
          }
        }
      });

      const bootStart = performance.now();
      await page.goto(BASE_URL);
      await page.waitForFunction(
        () => window.__MS_DIAG__?.getStateSnapshot().currentMapBounds?.mapId === 100000000,
        null,
        { timeout: 25_000 },
      );
      const timeToMapReadyMs = Math.round(performance.now() - bootStart);

      // Let background prewarm & NPC fetch settle for 2.5s
      await page.waitForTimeout(2500);
      trackingColdBoot = false;

      const coldBootPerf = await cdp.send('Performance.getMetrics');
      const coldHeapBytes = coldBootPerf.metrics.find((m) => m.name === 'JSHeapUsedSize')?.value ?? 0;
      const coldAssetStats = await page.evaluate(() => window.__MS_DIAG__.getAssetStats());

      const switchMapAndMeasure = async (mapId, label) => {
        const t0 = performance.now();
        await page.getByRole('button', { name: label, exact: true }).click();
        await page.waitForFunction(
          (id) => window.__MS_DIAG__?.getStateSnapshot().currentMapBounds?.mapId === id,
          mapId,
          { timeout: 20_000 },
        );
        const elapsedMs = Math.round(performance.now() - t0);
        await page.waitForTimeout(400);
        return { mapId, label, elapsedMs };
      };

      // Pass 1: cold traversal across remaining 6 maps + back to Henesys
      const coldSwitches = [];
      for (const m of [...MAPS_ORDER.slice(1), MAPS_ORDER[0]]) {
        coldSwitches.push(await switchMapAndMeasure(m.id, m.label));
      }

      // Pass 2: warm traversal across all 7 maps
      const warmSwitches = [];
      for (const m of [...MAPS_ORDER.slice(1), MAPS_ORDER[0]]) {
        warmSwitches.push(await switchMapAndMeasure(m.id, m.label));
      }

      // Open CashShop & Salon briefly to exercise preview stages
      await page.getByRole('button', { name: /现金商城/ }).click();
      await page.waitForSelector('.ms-shop-window');
      await page.waitForTimeout(400);
      await page.keyboard.press('Escape');

      await page.getByRole('button', { name: /美发整形屋/ }).click();
      await page.waitForSelector('.ms-shop-window');
      await page.waitForTimeout(400);
      await page.keyboard.press('Escape');

      const postPerf = await cdp.send('Performance.getMetrics');
      const postHeapBytes = postPerf.metrics.find((m) => m.name === 'JSHeapUsedSize')?.value ?? 0;
      const postAssetStats = await page.evaluate(() => window.__MS_DIAG__.getAssetStats());

      const report = {
        phase: phaseArg,
        timestamp: new Date().toISOString(),
        coldBoot: {
          timeToMapReadyMs,
          totalRequests,
          totalBytes,
          byCategory,
          jsHeapBytes: coldHeapBytes,
          assets: coldAssetStats,
        },
        coldSwitches,
        warmSwitches,
        postTraversal: {
          jsHeapBytes: postHeapBytes,
          assets: postAssetStats,
        },
      };

      console.log(JSON.stringify(report, null, 2));

      const outPath = path.resolve(`.tmp-perf-${phaseArg}.json`);
      fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
      console.error(
        `[perf:${phaseArg}] coldRequests=${totalRequests} (${formatMb(totalBytes)}), mapReady=${timeToMapReadyMs}ms, postTextures=${postAssetStats.textureCount}, activeMapTex=${postAssetStats.mapTextureUrls.length}, estGpu=${formatMb(postAssetStats.estimatedTextureGpuBytes)}`,
      );
    } finally {
      await browser.close();
    }
  } finally {
    server.kill('SIGTERM');
  }
}

runMeasurement().catch((err) => {
  console.error(err);
  process.exit(1);
});
