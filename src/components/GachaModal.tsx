import { useState } from 'react';
import { resolveAssetUrl } from '../engine/AssetLoader';
import { audioManager } from '../engine/AudioManager';
import { categoryToEquipSlot, useGameStore } from '../store/useGameStore';
import { useRuntimeStore } from '../store/useRuntimeStore';
import type { ChairRarity, ItemCategory } from '../types/assets';
import type { GachaReward } from '../types/game';

const RARITY_LABELS: Record<ChairRarity, string> = {
  common: '经典',
  rare: '稀有',
  epic: '史诗',
  legendary: '传说绝版',
};

export function GachaModal() {
  const manifest = useRuntimeStore((s) => s.manifest);
  const playerName = useGameStore((s) => s.playerName);
  const gachaPullCount = useGameStore((s) => s.gachaPullCount);
  const unlockedChairs = useGameStore((s) => s.unlockedChairs);
  const unlockItem = useGameStore((s) => s.unlockItem);
  const equipChair = useGameStore((s) => s.equipChair);
  const equipItem = useGameStore((s) => s.equipItem);
  const incrementGachaPulls = useGameStore((s) => s.incrementGachaPulls);
  const pushMegaphone = useRuntimeStore((s) => s.pushMegaphone);
  const setActiveModal = useRuntimeStore((s) => s.setActiveModal);

  const [results, setResults] = useState<GachaReward[]>([]);

  const pull = (times: number) => {
    const chairs = manifest?.chairs ?? [];
    const equipCats: ItemCategory[] = ['cape', 'weapon', 'cap', 'longcoat', 'accessory'];
    const equipPool: { id: number; name: string; iconPath?: string; category: ItemCategory; subCategory?: string }[] = [];
    for (const cat of equipCats) {
      for (const entry of manifest?.items[cat] ?? []) {
        equipPool.push({
          id: entry.id,
          name: entry.zhName || entry.name,
          iconPath: entry.iconPath,
          category: cat,
          subCategory: entry.subCategory,
        });
      }
    }

    if (chairs.length === 0 && equipPool.length === 0) {
      pushMegaphone('离线扭蛋资源尚未合入，请待素材抓取完成后再抽！', 'blue');
      return;
    }

    audioManager.playSfx('gacha_open');
    const batch: GachaReward[] = [];

    for (let i = 0; i < times; i++) {
      const roll = Math.random();
      const rarity: ChairRarity =
        roll < 0.08 ? 'legendary' : roll < 0.28 ? 'epic' : roll < 0.6 ? 'rare' : 'common';

      // Bias legendary/epic heavily toward chairs & capes/weapons
      const pickChair = chairs.length > 0 && (equipPool.length === 0 || Math.random() < 0.45);
      if (pickChair) {
        const chosen = chairs[Math.floor(Math.random() * chairs.length)];
        const isNew = unlockItem('chair', chosen.id);
        const reward: GachaReward = {
          kind: 'chair',
          id: chosen.id,
          name: chosen.zhName || chosen.name,
          iconPath: chosen.iconPath,
          rarity: chosen.rarity ?? rarity,
          isNew,
        };
        batch.push(reward);
        if (reward.rarity === 'legendary' || reward.rarity === 'epic') {
          pushMegaphone(
            `[百宝箱] 恭喜 ${playerName} 抽中了 ${RARITY_LABELS[reward.rarity]}椅子【${reward.name}】！`,
            reward.rarity === 'legendary' ? 'red' : 'blue',
          );
        }
      } else {
        const chosen = equipPool[Math.floor(Math.random() * equipPool.length)];
        const isNew = unlockItem('item', chosen.id);
        const reward: GachaReward = {
          kind: 'item',
          id: chosen.id,
          name: chosen.name,
          iconPath: chosen.iconPath,
          rarity,
          category: chosen.category,
          subCategory: chosen.subCategory,
          isNew,
        };
        batch.push(reward);
        if (rarity === 'legendary') {
          pushMegaphone(
            `[百宝箱] 恭喜 ${playerName} 抽中了 传说绝版点装【${reward.name}】！`,
            'gold',
          );
        }
      }
    }

    incrementGachaPulls(times);
    setResults(batch);
  };

  const applyReward = (r: GachaReward) => {
    audioManager.playSfx('bt_click');
    if (r.kind === 'chair') {
      equipChair(r.id);
    } else if (r.kind === 'item' && r.category) {
      const slot = categoryToEquipSlot(r.category as ItemCategory, r.subCategory);
      if (slot) equipItem(slot, r.id);
    }
  };

  const totalChairs = manifest?.chairs.length ?? 0;

  return (
    <div
      className="ms-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="百宝箱扭蛋机"
      onClick={() => setActiveModal('none')}
    >
      <div
        className="ms-window"
        style={{ width: 'min(740px, 94vw)', maxHeight: '85vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ms-window-header amber">
          <span>🎰 射手村猪猪扭蛋机 / 百宝箱（免费无限抽！）</span>
          <button
            type="button"
            className="ms-close-btn"
            onClick={() => setActiveModal('none')}
            aria-label="关闭扭蛋机"
          >
            ✕
          </button>
        </div>

        <div
          style={{
            padding: '12px 16px',
            background: '#fffbeb',
            borderBottom: '1px solid #fde68a',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div style={{ fontSize: 12, color: '#78350f', fontWeight: 600 }}>
            累计抽卡：<b>{gachaPullCount}</b> 次 · 椅子图鉴：<b>{unlockedChairs.length}</b> /{' '}
            <b>{totalChairs}</b>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="ms-btn primary" onClick={() => pull(1)}>
              🎲 单抽一次
            </button>
            <button type="button" className="ms-btn amber" onClick={() => pull(10)}>
              ✨ 豪爽十连抽！
            </button>
          </div>
        </div>

        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {results.length === 0 ? (
            <div style={{ padding: '44px 20px', textAlign: 'center', color: '#64748b', fontSize: 13 }}>
              点击上方按钮开启 079 百宝箱！抽中史诗 / 传说绝版外观会触发经典全服祝贺喇叭 🎉
              <br />
              抽到的椅子与点装可直接在下方点击一键穿戴。
            </div>
          ) : (
            <div className="ms-gacha-grid">
              {results.map((r, idx) => (
                <button
                  key={`${r.id}_${idx}`}
                  type="button"
                  className={`ms-item-card ms-rarity-${r.rarity}`}
                  onClick={() => applyReward(r)}
                  title="点击立刻装备"
                >
                  <div
                    style={{
                      fontSize: 10,
                      fontWeight: 800,
                      color:
                        r.rarity === 'legendary'
                          ? '#b45309'
                          : r.rarity === 'epic'
                            ? '#7e22ce'
                            : r.rarity === 'rare'
                              ? '#1d4ed8'
                              : '#64748b',
                    }}
                  >
                    {RARITY_LABELS[r.rarity]} {r.isNew ? 'NEW' : ''}
                  </div>
                  <div className="ms-item-icon">
                    {r.iconPath ? (
                      <img src={resolveAssetUrl(r.iconPath)} alt={r.name} loading="lazy" decoding="async" />
                    ) : (
                      <span>{r.kind === 'chair' ? '🪑' : '🎁'}</span>
                    )}
                  </div>
                  <div className="ms-item-name">{r.name}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
