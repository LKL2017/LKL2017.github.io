import { expect, test } from '@playwright/test';

declare global {
  interface Window {
    __MS_SET_ITEM_LOG__?: { key: string }[];
  }
}

test.describe('MapleStory 079 P0 Smoke Suite', () => {
  test('HUD-01 & Stage1 storage isolation: cold boot, walk/jump/idle/modal produce 0 localStorage writes', async ({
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

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const loc = msg.location()?.url ? ` (${msg.location().url})` : '';
        consoleErrors.push(`${msg.text()}${loc}`);
      }
    });
    page.on('response', (res) => {
      if (res.status() >= 400) failedResponses.push({ url: res.url(), status: res.status() });
    });

    await page.goto('/');
    await page.waitForSelector('canvas', { timeout: 15_000 });
    await page.waitForFunction(
      () => {
        const snap = window.__MS_DIAG__?.getStateSnapshot();
        return Boolean(snap?.assetsReady && snap.currentMapBounds?.mapId === 100000000);
      },
      null,
      { timeout: 15_000 },
    );

    await expect(page.locator('.ms-minimap-header')).toContainText('射手村');
    await expect(page.locator('.ms-name-input')).toHaveValue('枫叶旅人');

    // Clear boot sync log, then walk, jump, idle 2s, and open/close help modal
    await page.evaluate(() => {
      window.__MS_SET_ITEM_LOG__ = [];
    });

    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(450);
    await page.keyboard.up('ArrowRight');
    await page.keyboard.press('Space');
    await page.waitForTimeout(2000);

    await page.getByRole('button', { name: '⌨️ 键位' }).click();
    await expect(page.locator('.ms-window-header')).toContainText('079 经典键位');
    await page.keyboard.press('Escape');
    await expect(page.locator('.ms-window-header')).toHaveCount(0);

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

  test('SHOP-02 & HUD-04: Cash Shop equips/presets & modal key isolation', async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => window.__MS_DIAG__?.getStateSnapshot().assetsReady);

    await page.getByRole('button', { name: /现金商城/ }).click();
    await expect(page.locator('.ms-shop-window')).toBeVisible();

    // Equip first longcoat, apply transparent set, save a preset
    await page.locator('.ms-item-card').nth(1).click();
    await page.getByRole('button', { name: /一键装备全套透明装/ }).click();
    await page.getByRole('button', { name: /衣柜预设/ }).click();
    await page.locator('.ms-shop-left input[placeholder]').fill('冒冒穿搭');
    await page.getByRole('button', { name: /保存当前穿搭/ }).click();
    await expect(page.getByRole('button', { name: '保存当前穿搭 (1/8)' })).toBeVisible();
    await expect(page.getByText('冒冒穿搭')).toBeVisible();

    // Verify keyboard movement & HUD toggle are blocked while modal is open
    const beforePos = await page.evaluate(() => window.__MS_DIAG__!.getStateSnapshot().playerWorldPos);
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(300);
    await page.keyboard.up('ArrowRight');
    await page.keyboard.press('Space');
    await page.keyboard.press('KeyH');

    const duringModal = await page.evaluate(() => window.__MS_DIAG__!.getStateSnapshot());
    expect(duringModal.playerWorldPos.x).toBe(beforePos.x);
    expect(duringModal.hudHidden).toBe(false);

    // Close modal with Escape and confirm movement resumes
    await page.keyboard.press('Escape');
    await expect(page.locator('.ms-shop-window')).toHaveCount(0);

    await page.keyboard.down('ArrowRight');
    try {
      await page.waitForFunction(
        (startX) => window.__MS_DIAG__!.getStateSnapshot().playerWorldPos.x > startX + 15,
        beforePos.x,
        { timeout: 5_000 },
      );
    } finally {
      await page.keyboard.up('ArrowRight');
    }

    const afterPos = await page.evaluate(() => window.__MS_DIAG__!.getStateSnapshot().playerWorldPos);
    expect(afterPos.x).toBeGreaterThan(beforePos.x + 15);
  });

  test('MAP-01 & MAP-02: sitting resets on map change and rapid town switching keeps last target', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await page.waitForFunction(
      () => window.__MS_DIAG__?.getStateSnapshot().currentMapBounds?.mapId === 100000000,
    );

    // Sit then switch map -> sitting must reset
    await page.keyboard.press('KeyC');
    await page.waitForFunction(() => window.__MS_DIAG__?.getStateSnapshot().isSitting === true);

    await page.getByRole('button', { name: '魔法密林', exact: true }).click();
    await page.waitForFunction(
      () => window.__MS_DIAG__?.getStateSnapshot().currentMapBounds?.mapId === 101000000,
    );
    const afterSwitch = await page.evaluate(() => window.__MS_DIAG__!.getStateSnapshot());
    expect(afterSwitch.isSitting).toBe(false);

    // Rapidly click multiple towns without waiting
    await page.getByRole('button', { name: '明珠港', exact: true }).click();
    await page.getByRole('button', { name: '天空之城', exact: true }).click();
    await page.getByRole('button', { name: '玩具城', exact: true }).click();

    await page.waitForFunction(
      () => window.__MS_DIAG__?.getStateSnapshot().currentMapBounds?.mapId === 220000000,
      null,
      { timeout: 15_000 },
    );
    await page.waitForTimeout(500);
    const finalSnap = await page.evaluate(() => window.__MS_DIAG__!.getStateSnapshot());
    expect(finalSnap.currentMapId).toBe(220000000);
    await expect(page.locator('.ms-minimap-header')).toContainText('玩具城');
    expect(pageErrors).toEqual([]);
  });

  test('SAVE-01: persisted profile, map, job, and audio survive page reload', async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => window.__MS_DIAG__?.getStateSnapshot().assetsReady);

    const nameInput = page.locator('.ms-name-input');
    await nameInput.fill('测试小法师');
    await nameInput.press('Enter');

    await page.getByRole('button', { name: '法师', exact: true }).click();
    await page.getByRole('button', { name: '魔法密林', exact: true }).click();
    await page.getByRole('button', { name: '🔊 音乐' }).click();

    await page.waitForFunction(
      () => {
        const s = window.__MS_DIAG__?.getStateSnapshot();
        return s?.playerName === '测试小法师' && s.job === 'magician' && s.currentMapId === 101000000 && s.muted;
      },
    );

    await page.reload();
    await page.waitForFunction(
      () => window.__MS_DIAG__?.getStateSnapshot().currentMapBounds?.mapId === 101000000,
    );

    const restored = await page.evaluate(() => window.__MS_DIAG__!.getStateSnapshot());
    expect(restored.playerName).toBe('测试小法师');
    expect(restored.job).toBe('magician');
    expect(restored.currentMapId).toBe(101000000);
    expect(restored.muted).toBe(true);
    await expect(page.locator('.ms-name-input')).toHaveValue('测试小法师');
    await expect(page.locator('.ms-minimap-header')).toContainText('魔法密林');
  });

  test('Stage 3B texture eviction: 2 rounds across all 7 maps keeps <= 2 active map textures with 0 errors', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await page.waitForFunction(
      () => window.__MS_DIAG__?.getStateSnapshot().currentMapBounds?.mapId === 100000000,
    );

    const route = [
      { id: 101000000, label: '魔法密林' },
      { id: 104000000, label: '明珠港' },
      { id: 200000000, label: '天空之城' },
      { id: 220000000, label: '玩具城' },
      { id: 104040000, label: '射手村训练场 I' },
      { id: 104010001, label: '猪的海岸' },
      { id: 100000000, label: '射手村' },
    ];

    for (let round = 0; round < 2; round++) {
      for (const m of route) {
        await page.getByRole('button', { name: m.label, exact: true }).click();
        await page.waitForFunction(
          (id) => {
            const snap = window.__MS_DIAG__?.getStateSnapshot();
            const stats = window.__MS_DIAG__?.getAssetStats();
            return (
              snap?.currentMapBounds?.mapId === id &&
              Boolean(stats?.retainedMapIds.includes(id))
            );
          },
          m.id,
          { timeout: 20_000 },
        );
        const stats = await page.evaluate(() => window.__MS_DIAG__!.getAssetStats());
        expect(stats.mapTextureUrls.length).toBeLessThanOrEqual(2);
        expect(stats.retainedMapIds.length).toBeLessThanOrEqual(2);
      }
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
