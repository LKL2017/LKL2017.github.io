import { expect, test } from '@playwright/test';

declare global {
  interface Window {
    __MS_SET_ITEM_LOG__?: { key: string }[];
  }
}

test.describe('MapleStory 079 Mobile Showcase & Resource Budget', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test('MOB-01: Cold boot uses WebP tiles (no monolithic map.png), low request/byte budget, 0 errors, and 0 layout overflow', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.__MS_SET_ITEM_LOG__ = [];
      const origSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (this === window.localStorage) {
          window.__MS_SET_ITEM_LOG__!.push({ key });
        }
        return origSetItem.call(this, key, value);
      };
    });

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const failedResponses: { url: string; status: number }[] = [];
    const requestedUrls: string[] = [];
    const byCat: Record<string, { count: number; bytes: number }> = {};
    let totalBytes = 0;
    let trackingColdBoot = true;

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('response', async (res) => {
      if (res.status() >= 400) {
        failedResponses.push({ url: res.url(), status: res.status() });
      }
      if (!trackingColdBoot) return;
      requestedUrls.push(res.url());
      const path = new URL(res.url()).pathname;
      const cat = path.startsWith('/assets/') ? path.slice('/assets/'.length).split('/')[0] : 'app';
      const entry = (byCat[cat] ??= { count: 0, bytes: 0 });
      entry.count += 1;
      const lenHeader = res.headers()['content-length'];
      if (lenHeader) {
        const b = Number(lenHeader) || 0;
        totalBytes += b;
        entry.bytes += b;
      } else {
        try {
          const buf = await res.body();
          totalBytes += buf.byteLength;
          entry.bytes += buf.byteLength;
        } catch {
          // ignore
        }
      }
    });

    await page.goto('/');
    await page.waitForSelector('canvas', { timeout: 15_000 });
    await page.waitForFunction(
      () => {
        const snap = window.__MS_DIAG__?.getStateSnapshot();
        return Boolean(snap?.assetsReady && snap.currentMapBounds?.mapId === 100000000 && snap.isMobileMode);
      },
      null,
      { timeout: 15_000 },
    );

    await page.waitForTimeout(1500);
    trackingColdBoot = false;

    await expect(page.locator('.ms-mobile-map-btn')).toContainText('射手村');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    const mobileStats = await page.evaluate(() => window.__MS_DIAG__!.getAssetStats());
    console.log(
      `[MOB-01 metrics] requests=${requestedUrls.length}, bytes=${(totalBytes / 1024).toFixed(1)}KB, tiles=${mobileStats.mapTileUrls.length}, textures=${mobileStats.textureCount}, gpuMB=${(mobileStats.estimatedTextureGpuBytes / (1024 * 1024)).toFixed(2)}MB, byCat=${JSON.stringify(byCat)}`,
    );

    // Must load WebP map tiles and MUST NOT fetch monolithic map.png on mobile
    expect(requestedUrls.some((u) => /\/maps\/100000000\/tiles\/\d+_\d+\.webp$/.test(u))).toBe(true);
    expect(requestedUrls.some((u) => /\/maps\/\d+\/map\.png$/.test(u))).toBe(false);
    expect(requestedUrls.length).toBeLessThan(150);
    expect(totalBytes).toBeLessThan(4.2 * 1024 * 1024);
    expect(mobileStats.estimatedTextureGpuBytes).toBeLessThan(25 * 1024 * 1024);

    // Clear boot log, verify attack/skill/job switch produce 0 localStorage writes on runtime state
    await page.evaluate(() => {
      window.__MS_SET_ITEM_LOG__ = [];
    });

    await page.getByRole('button', { name: /普通攻击/ }).tap();
    await page.getByRole('button', { name: /释放技能/ }).tap();
    await page.getByRole('button', { name: '跳跃' }).tap();

    // Test touch D-pad movement out of the box (no mode toggle needed)
    const beforeMove = await page.evaluate(() => window.__MS_DIAG__!.getStateSnapshot().playerWorldPos);
    const rightDpad = page.getByRole('button', { name: '向右移动' });
    await expect(rightDpad).toBeVisible();
    const box = await rightDpad.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    try {
      await page.waitForFunction(
        (startX) => window.__MS_DIAG__!.getStateSnapshot().playerWorldPos.x > startX + 12,
        beforeMove.x,
        { timeout: 5_000 },
      );
    } finally {
      await page.mouse.up();
    }

    const writeCount = await page.evaluate(
      () =>
        (window.__MS_SET_ITEM_LOG__ ?? []).filter((e) => e.key === 'maplestory-079-nostalgia-v1')
          .length,
    );
    expect(writeCount).toBe(0);
    expect(failedResponses).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('MOB-02: Touch showcase, single-WebGL Wardrobe Bottom Sheet, lazy face grid, weapon demo, and chair sit', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await page.waitForFunction(
      () => Boolean(window.__MS_DIAG__?.getStateSnapshot().assetsReady && window.__MS_DIAG__?.getStateSnapshot().isMobileMode),
      null,
      { timeout: 15_000 },
    );

    // Switch job to Magician and trigger Teleport showcase
    await page.getByRole('tab', { name: '法师' }).tap();
    await expect(page.getByRole('button', { name: '法师瞬间移动' })).toBeVisible();
    await page.getByRole('button', { name: '法师瞬间移动' }).tap();

    // Open unified mobile wardrobe bottom sheet -> must keep single WebGL canvas!
    await page.getByRole('button', { name: '👗 试衣换装' }).tap();
    const sheet = page.locator('.ms-mobile-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAttribute('role', 'dialog');

    const canvasCount = await page.evaluate(() => window.__MS_DIAG__!.getStateSnapshot().activeCanvasCount);
    expect(canvasCount).toBe(1);

    // Weapon tab: equip a weapon, use micro-bar strike & auto-combo toggle
    await page.getByRole('tab', { name: '⚔️ 武器' }).tap();
    const firstWeaponBtn = sheet.locator('.ms-item-card').nth(1);
    await expect(firstWeaponBtn).toHaveJSProperty('tagName', 'BUTTON');
    await firstWeaponBtn.tap();
    await page.getByRole('button', { name: '⚔️ 试挥' }).tap();
    await page.getByRole('button', { name: '🔁 连招' }).tap();
    await page.waitForFunction(() => window.__MS_DIAG__!.getStateSnapshot().autoAttackDemo === true);
    await page.getByRole('button', { name: '🔁 连招' }).tap();

    // Salon tab -> Face sub-tab: verify chunked rendering (<= 48 cards, NOT all 536 at once)
    await page.getByRole('tab', { name: '✂️ 美发' }).tap();
    await page.getByRole('button', { name: /脸型/ }).tap();
    const renderedFaceCards = await sheet.locator('.ms-item-card').count();
    expect(renderedFaceCards).toBeGreaterThan(0);
    expect(renderedFaceCards).toBeLessThanOrEqual(48);

    // Chair & Pet tab -> tapping a chair equips and sits immediately on live stage
    await page.getByRole('tab', { name: '🪑 椅宠' }).tap();
    await sheet.locator('.ms-item-card').first().tap();
    await page.waitForFunction(() => window.__MS_DIAG__!.getStateSnapshot().isSitting === true);

    await page.getByRole('button', { name: '关闭试衣间' }).tap();
    await expect(sheet).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });

  test('MOB-03: Mobile map switch uses WebP tiles and retains <= 1 map', async ({ page }) => {
    const pageErrors: string[] = [];
    const monoMapRequests: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('request', (req) => {
      if (/\/maps\/\d+\/map\.png$/.test(req.url())) {
        monoMapRequests.push(req.url());
      }
    });

    await page.goto('/');
    await page.waitForFunction(
      () => window.__MS_DIAG__?.getStateSnapshot().currentMapBounds?.mapId === 100000000,
      null,
      { timeout: 15_000 },
    );

    await page.getByRole('button', { name: '切换地图' }).tap();
    await page.getByRole('button', { name: '魔法密林', exact: true }).tap();

    await page.waitForFunction(
      () => {
        const snap = window.__MS_DIAG__?.getStateSnapshot();
        const stats = window.__MS_DIAG__?.getAssetStats();
        return snap?.currentMapBounds?.mapId === 101000000 && Boolean(stats?.retainedMapIds.includes(101000000));
      },
      null,
      { timeout: 15_000 },
    );

    const stats = await page.evaluate(() => window.__MS_DIAG__!.getAssetStats());
    expect(stats.retainedMapIds).toEqual([101000000]);
    expect(stats.mapTileUrls.length).toBeGreaterThan(0);
    expect(monoMapRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('MOB-04: Narrow (360x640) and standard (390x844) layout audit has zero wrapping, occlusion, or overflow', async ({
    page,
  }) => {
    const viewports = [
      { width: 360, height: 640 },
      { width: 390, height: 844 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      await page.goto('/');
      await page.waitForFunction(
        () => Boolean(window.__MS_DIAG__?.getStateSnapshot().assetsReady && window.__MS_DIAG__?.getStateSnapshot().isMobileMode),
        null,
        { timeout: 15_000 },
      );

      // Select Magician (shows extra ⚡ Teleport button) and open expression tray
      await page.getByRole('tab', { name: '法师' }).tap();
      await page.getByRole('button', { name: '面部表情' }).tap();

      const mainAudit = await page.evaluate(() => {
        const overlaps = (a: DOMRect, b: DOMRect) =>
          !(a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5);

        const mapBtn = document.querySelector('.ms-mobile-map-btn')?.getBoundingClientRect();
        const topActions = document.querySelector('.ms-mobile-top-actions')?.getBoundingClientRect();
        const jobScroll = document.querySelector('.ms-mobile-job-scroll')?.getBoundingClientRect();
        const zoomPill = document.querySelector('.ms-mobile-zoom-pill')?.getBoundingClientRect();
        const dpad = document.querySelector('.ms-dpad')?.getBoundingClientRect();
        const combat = document.querySelector('.ms-mobile-combat-cluster')?.getBoundingClientRect();
        const gamepad = document.querySelector('.ms-mobile-gamepad-row')?.getBoundingClientRect();
        const utilBar = document.querySelector('.ms-mobile-util-bar')?.getBoundingClientRect();
        const exprTray = document.querySelector('.ms-mobile-expr-tray')?.getBoundingClientRect();

        const utilButtons = Array.from(document.querySelectorAll('.ms-mobile-util-bar button')).map((el) =>
          el.getBoundingClientRect(),
        );
        const exprPills = Array.from(document.querySelectorAll('.ms-mobile-expr-pill')).map((el) =>
          el.getBoundingClientRect(),
        );

        return {
          overflowX: document.documentElement.scrollWidth > window.innerWidth,
          topOverlap: Boolean(mapBtn && topActions && overlaps(mapBtn, topActions)),
          subOverlap: Boolean(jobScroll && zoomPill && overlaps(jobScroll, zoomPill)),
          gamepadOverlap: Boolean(dpad && combat && overlaps(dpad, combat)),
          dockOverlap: Boolean(gamepad && utilBar && overlaps(gamepad, utilBar)),
          exprOverlap: Boolean(exprTray && gamepad && overlaps(exprTray, gamepad)),
          maxUtilBtnHeight: Math.max(...utilButtons.map((r) => r.height)),
          maxExprPillHeight: Math.max(...exprPills.map((r) => r.height)),
          mapBtnHeight: mapBtn?.height ?? 0,
          zoomPillHeight: zoomPill?.height ?? 0,
        };
      });

      expect(mainAudit.overflowX).toBe(false);
      expect(mainAudit.topOverlap).toBe(false);
      expect(mainAudit.subOverlap).toBe(false);
      expect(mainAudit.gamepadOverlap).toBe(false);
      expect(mainAudit.dockOverlap).toBe(false);
      expect(mainAudit.exprOverlap).toBe(false);
      expect(mainAudit.maxUtilBtnHeight).toBeLessThanOrEqual(46);
      expect(mainAudit.maxExprPillHeight).toBeLessThanOrEqual(44);
      expect(mainAudit.mapBtnHeight).toBeLessThanOrEqual(44);
      expect(mainAudit.zoomPillHeight).toBeLessThanOrEqual(38);

      // Open Wardrobe Sheet and audit header / microbar / tabs / weapon strip
      await page.getByRole('button', { name: '👗 试衣换装' }).tap();
      await expect(page.locator('.ms-mobile-sheet')).toBeVisible();
      await page.getByRole('tab', { name: '⚔️ 武器' }).tap();

      const sheetAudit = await page.evaluate(() => {
        const overlaps = (a: DOMRect, b: DOMRect) =>
          !(a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5);

        const microbar = document.querySelector('.ms-sheet-microbar')?.getBoundingClientRect();
        const header = document.querySelector('.ms-sheet-header')?.getBoundingClientRect();
        const title = document.querySelector('.ms-sheet-title')?.getBoundingClientRect();
        const microBtns = Array.from(document.querySelectorAll('.ms-micro-btn')).map((el) =>
          el.getBoundingClientRect(),
        );
        return {
          overflowX: document.documentElement.scrollWidth > window.innerWidth,
          microOverlapHeader: Boolean(microbar && header && overlaps(microbar, header)),
          maxMicroBtnHeight: Math.max(...microBtns.map((r) => r.height)),
          titleHeight: title?.height ?? 0,
        };
      });

      expect(sheetAudit.overflowX).toBe(false);
      expect(sheetAudit.microOverlapHeader).toBe(false);
      expect(sheetAudit.maxMicroBtnHeight).toBeLessThanOrEqual(42);
      expect(sheetAudit.titleHeight).toBeLessThanOrEqual(32);

      await page.getByRole('button', { name: '关闭试衣间' }).tap();
    }
  });

  test('MOB-05: Mobile landscape (667x375 & 844x390) handheld layout, D-pad walk, skill, and side wardrobe audit', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const viewports = [
      { width: 667, height: 375 },
      { width: 844, height: 390 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      await page.goto('/');
      await page.waitForFunction(
        () => {
          const snap = window.__MS_DIAG__?.getStateSnapshot();
          return Boolean(snap?.assetsReady && snap.isMobileMode && snap.isMobileLandscape);
        },
        null,
        { timeout: 15_000 },
      );

      // Select Magician (shows ⚡ Teleport) & open expression tray
      await page.getByRole('tab', { name: '法师' }).tap();
      await page.getByRole('button', { name: '面部表情' }).tap();

      const audit = await page.evaluate(() => {
        const overlaps = (a: DOMRect, b: DOMRect) =>
          !(a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5);

        const mapBtn = document.querySelector('.ms-mobile-map-btn')?.getBoundingClientRect();
        const jobScroll = document.querySelector('.ms-mobile-job-scroll')?.getBoundingClientRect();
        const topActions = document.querySelector('.ms-mobile-top-actions')?.getBoundingClientRect();
        const dpad = document.querySelector('.ms-dpad')?.getBoundingClientRect();
        const utilBar = document.querySelector('.ms-mobile-util-bar')?.getBoundingClientRect();
        const exprTray = document.querySelector('.ms-mobile-expr-tray')?.getBoundingClientRect();
        const combat = document.querySelector('.ms-mobile-combat-cluster')?.getBoundingClientRect();
        const utilBtns = Array.from(document.querySelectorAll('.ms-mobile-util-bar button')).map((el) =>
          el.getBoundingClientRect(),
        );

        return {
          overflowX: document.documentElement.scrollWidth > window.innerWidth,
          topOverlapMapJob: Boolean(mapBtn && jobScroll && overlaps(mapBtn, jobScroll)),
          topOverlapJobActions: Boolean(jobScroll && topActions && overlaps(jobScroll, topActions)),
          bottomOverlapDpadUtil: Boolean(dpad && utilBar && overlaps(dpad, utilBar)),
          bottomOverlapUtilCombat: Boolean(utilBar && combat && overlaps(utilBar, combat)),
          exprOverlapDpad: Boolean(exprTray && dpad && overlaps(exprTray, dpad)),
          exprOverlapCombat: Boolean(exprTray && combat && overlaps(exprTray, combat)),
          exprOverlapUtil: Boolean(exprTray && utilBar && overlaps(exprTray, utilBar)),
          maxUtilHeight: Math.max(...utilBtns.map((r) => r.height)),
          mapBtnHeight: mapBtn?.height ?? 0,
        };
      });

      expect(audit.overflowX).toBe(false);
      expect(audit.topOverlapMapJob).toBe(false);
      expect(audit.topOverlapJobActions).toBe(false);
      expect(audit.bottomOverlapDpadUtil).toBe(false);
      expect(audit.bottomOverlapUtilCombat).toBe(false);
      expect(audit.exprOverlapDpad).toBe(false);
      expect(audit.exprOverlapCombat).toBe(false);
      expect(audit.exprOverlapUtil).toBe(false);
      expect(audit.maxUtilHeight).toBeLessThanOrEqual(40);
      expect(audit.mapBtnHeight).toBeLessThanOrEqual(38);

      // Walk right via D-pad & cast skill
      const beforeMove = await page.evaluate(() => window.__MS_DIAG__!.getStateSnapshot().playerWorldPos);
      const rightBtn = page.getByRole('button', { name: '向右移动' });
      const box = await rightBtn.boundingBox();
      expect(box).not.toBeNull();
      await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
      await page.mouse.down();
      try {
        await page.waitForFunction(
          (startX) => window.__MS_DIAG__!.getStateSnapshot().playerWorldPos.x > startX + 12,
          beforeMove.x,
          { timeout: 5_000 },
        );
      } finally {
        await page.mouse.up();
      }
      await page.getByRole('button', { name: /释放技能/ }).tap();

      // Open right-side wardrobe drawer -> single canvas + microbar cleanly in left stage
      await page.getByRole('button', { name: '👗 试衣' }).tap();
      const sheet = page.locator('.ms-mobile-sheet.is-landscape');
      await expect(sheet).toBeVisible();

      const sheetAudit = await page.evaluate(() => {
        const overlaps = (a: DOMRect, b: DOMRect) =>
          !(a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5);
        const sheetRect = document.querySelector('.ms-mobile-sheet.is-landscape')?.getBoundingClientRect();
        const microRect = document.querySelector('.ms-sheet-microbar')?.getBoundingClientRect();
        const microBtns = Array.from(document.querySelectorAll('.ms-micro-btn')).map((el) =>
          el.getBoundingClientRect(),
        );
        return {
          overflowX: document.documentElement.scrollWidth > window.innerWidth,
          sheetLeft: sheetRect?.left ?? 0,
          sheetHeight: sheetRect?.height ?? 0,
          microOverlapSheet: Boolean(sheetRect && microRect && overlaps(microRect, sheetRect)),
          maxMicroHeight: Math.max(...microBtns.map((r) => r.height)),
          canvasCount: window.__MS_DIAG__!.getStateSnapshot().activeCanvasCount,
        };
      });

      expect(sheetAudit.overflowX).toBe(false);
      expect(sheetAudit.canvasCount).toBe(1);
      expect(sheetAudit.sheetLeft).toBeGreaterThanOrEqual(vp.width * 0.44);
      expect(sheetAudit.sheetHeight).toBeGreaterThanOrEqual(vp.height - 2);
      expect(sheetAudit.microOverlapSheet).toBe(false);
      expect(sheetAudit.maxMicroHeight).toBeLessThanOrEqual(40);

      await page.getByRole('button', { name: '关闭试衣间' }).tap();
    }

    expect(pageErrors).toEqual([]);
  });
});
