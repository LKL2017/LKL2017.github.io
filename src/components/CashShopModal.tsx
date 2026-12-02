import { useState } from 'react';
import { resolveAssetUrl } from '../engine/AssetLoader';
import { audioManager } from '../engine/AudioManager';
import { useChunkedList } from '../hooks/useChunkedList';
import { categoryToEquipSlot, useGameStore } from '../store/useGameStore';
import { useRuntimeStore } from '../store/useRuntimeStore';
import type { ItemCategory } from '../types/assets';
import { AvatarPreviewBox } from './AvatarPreviewBox';

type ShopTab = Exclude<ItemCategory, 'hair' | 'face'> | 'chair' | 'pet' | 'presets';

const SHOP_TABS: { key: ShopTab; label: string }[] = [
  { key: 'cap', label: '帽子' },
  { key: 'longcoat', label: '套服' },
  { key: 'coat', label: '上衣' },
  { key: 'pants', label: '下装' },
  { key: 'cape', label: '披风' },
  { key: 'shoes', label: '鞋子' },
  { key: 'glove', label: '手套' },
  { key: 'accessory', label: '饰品' },
  { key: 'weapon', label: '武器' },
  { key: 'shield', label: '盾牌' },
  { key: 'chair', label: '🪑 椅子' },
  { key: 'pet', label: '🐾 宠物' },
  { key: 'presets', label: '👗 衣柜预设' },
];

export function CashShopModal() {
  const manifest = useRuntimeStore((s) => s.manifest);
  const appearance = useGameStore((s) => s.appearance);
  const presets = useGameStore((s) => s.presets);
  const equipItem = useGameStore((s) => s.equipItem);
  const equipChair = useGameStore((s) => s.equipChair);
  const equipPet = useGameStore((s) => s.equipPet);
  const applyTransparentSet = useGameStore((s) => s.applyTransparentSet);
  const applyAppearance = useGameStore((s) => s.applyAppearance);
  const savePreset = useGameStore((s) => s.savePreset);
  const deletePreset = useGameStore((s) => s.deletePreset);
  const setActiveModal = useRuntimeStore((s) => s.setActiveModal);

  const [tab, setTab] = useState<ShopTab>('longcoat');
  const [presetName, setPresetName] = useState('');

  const items = tab !== 'chair' && tab !== 'pet' && tab !== 'presets' ? (manifest?.items[tab] ?? []) : [];
  const chairs = manifest?.chairs ?? [];
  const pets = manifest?.pets ?? [];
  const chunkedItems = useChunkedList(items, `shop_${tab}`, 40);
  const chunkedChairs = useChunkedList(chairs, `shop_${tab}`, 40);
  const chunkedPets = useChunkedList(pets, `shop_${tab}`, 40);

  return (
    <div
      className="ms-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="079 现金商城与试衣间"
      onClick={() => setActiveModal('none')}
    >
      <div className="ms-window ms-shop-window" onClick={(e) => e.stopPropagation()}>
        <div className="ms-window-header amber">
          <span>🛍️ 079 现金商城 & 零氪试衣间（点券：∞ 无限）</span>
          <button
            type="button"
            className="ms-close-btn"
            onClick={() => setActiveModal('none')}
            aria-label="关闭商城"
          >
            ✕
          </button>
        </div>

        <div className="ms-shop-body">
          <div className="ms-shop-left">
            <div className="ms-tab-bar" aria-label="商城分类">
              {SHOP_TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  aria-pressed={tab === t.key}
                  className={`ms-btn ${tab === t.key ? 'primary' : ''}`}
                  style={{ padding: '4px 9px', fontSize: 11 }}
                  onClick={() => {
                    audioManager.playSfx('tab_switch');
                    setTab(t.key);
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {tab === 'presets' ? (
              <div
                style={{
                  padding: 14,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  flex: 1,
                  minHeight: 0,
                  overflowY: 'auto',
                }}
              >
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    value={presetName}
                    maxLength={16}
                    onChange={(e) => setPresetName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        audioManager.playSfx('bt_click');
                        savePreset(presetName);
                        setPresetName('');
                      }
                    }}
                    placeholder="给当前穿搭起个名字（如：射手村白翅膀）"
                    style={{
                      flex: 1,
                      padding: '6px 10px',
                      borderRadius: 8,
                      border: '1.5px solid #94a3b8',
                      fontSize: 12,
                    }}
                  />
                  <button
                    type="button"
                    className="ms-btn amber"
                    onClick={() => {
                      audioManager.playSfx('bt_click');
                      savePreset(presetName);
                      setPresetName('');
                    }}
                  >
                    保存当前穿搭 ({presets.length}/8)
                  </button>
                </div>

                {presets.length === 0 ? (
                  <div style={{ color: '#64748b', fontSize: 13, padding: '24px 0', textAlign: 'center' }}>
                    还没有保存穿搭方案，搭配好造型后在上方点击保存吧！
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 8 }}>
                    {presets.map((p) => (
                      <div
                        key={p.id}
                        style={{
                          background: '#fff',
                          border: '1.5px solid #cbd5e1',
                          borderRadius: 10,
                          padding: 10,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{p.name}</div>
                        <div style={{ fontSize: 11, color: '#64748b' }}>
                          {new Date(p.savedAt).toLocaleString()}
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="ms-btn primary"
                            style={{ flex: 1 }}
                            onClick={() => {
                              audioManager.playSfx('bt_click');
                              applyAppearance(p.appearance);
                            }}
                          >
                            一键换装
                          </button>
                          <button
                            type="button"
                            className="ms-btn danger"
                            onClick={() => {
                              audioManager.playSfx('bt_click');
                              deletePreset(p.id);
                            }}
                          >
                            删
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : tab === 'chair' ? (
              <div className="ms-item-grid">
                {chairs.length === 0 ? (
                  <div style={{ gridColumn: '1 / -1', textAlign: 'center', color: '#64748b', padding: 32 }}>
                    离线椅子资源尚未合入 `public/assets/chairs/`。
                  </div>
                ) : (
                  <>
                    {chunkedChairs.visibleItems.map((c) => {
                      const equipped = appearance.chairId === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          aria-pressed={equipped}
                          className={`ms-item-card ${equipped ? 'equipped' : ''}`}
                          onClick={() => {
                            audioManager.playSfx('bt_click');
                            equipChair(c.id);
                          }}
                        >
                          <div className="ms-item-icon">
                            {c.iconPath ? (
                              <img src={resolveAssetUrl(c.iconPath)} alt={c.zhName || c.name} loading="lazy" decoding="async" />
                            ) : (
                              <span>🪑</span>
                            )}
                          </div>
                          <div className="ms-item-name">{c.zhName || c.name}</div>
                        </button>
                      );
                    })}
                    {chunkedChairs.hasMore && (
                      <div ref={chunkedChairs.sentinelRef} style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 8 }}>
                        <button type="button" className="ms-btn" onClick={chunkedChairs.showMore}>
                          加载更多椅子 ({chunkedChairs.visibleItems.length}/{chunkedChairs.totalCount})
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : tab === 'pet' ? (
              <div className="ms-item-grid">
                <button
                  type="button"
                  className="ms-item-card"
                  onClick={() => {
                    audioManager.playSfx('bt_click');
                    equipPet(undefined);
                  }}
                >
                  <div className="ms-item-icon">🚫</div>
                  <div className="ms-item-name">收回跟随宠物</div>
                </button>
                {chunkedPets.visibleItems.map((pet) => {
                  const equipped = appearance.petId === pet.id;
                  return (
                    <button
                      key={pet.id}
                      type="button"
                      aria-pressed={equipped}
                      className={`ms-item-card ${equipped ? 'equipped' : ''}`}
                      onClick={() => {
                        audioManager.playSfx('bt_click');
                        equipPet(equipped ? undefined : pet.id);
                      }}
                    >
                      <div className="ms-item-icon">
                        {pet.iconPath ? (
                          <img src={resolveAssetUrl(pet.iconPath)} alt={pet.zhName || pet.name} loading="lazy" decoding="async" />
                        ) : (
                          <span>🐾</span>
                        )}
                      </div>
                      <div className="ms-item-name">{pet.zhName || pet.name}</div>
                    </button>
                  );
                })}
                {chunkedPets.hasMore && (
                  <div ref={chunkedPets.sentinelRef} style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 8 }}>
                    <button type="button" className="ms-btn" onClick={chunkedPets.showMore}>
                      加载更多宠物 ({chunkedPets.visibleItems.length}/{chunkedPets.totalCount})
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="ms-item-grid">
                {/* Unequip slot card */}
                <button
                  type="button"
                  className="ms-item-card"
                  onClick={() => {
                    if (tab === 'accessory') {
                      audioManager.playSfx('bt_click');
                      equipItem('eyeAcc', undefined);
                      equipItem('faceAcc', undefined);
                      equipItem('earring', undefined);
                      return;
                    }
                    const slot = categoryToEquipSlot(tab);
                    if (slot) {
                      audioManager.playSfx('bt_click');
                      equipItem(slot, undefined);
                    }
                  }}
                >
                  <div className="ms-item-icon">🚫</div>
                  <div className="ms-item-name">卸下当前部位</div>
                </button>

                {items.length === 0 ? (
                  <div style={{ gridColumn: '1 / -1', textAlign: 'center', color: '#64748b', padding: 24 }}>
                    该分类离线素材待合入 `public/assets/items/{tab}/`。
                  </div>
                ) : (
                  <>
                    {chunkedItems.visibleItems.map((item) => {
                      const slot = categoryToEquipSlot(tab, item.subCategory);
                      const equipped = slot ? appearance.equips[slot] === item.id : false;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-pressed={equipped}
                          className={`ms-item-card ${equipped ? 'equipped' : ''}`}
                          onClick={() => {
                            if (!slot) return;
                            audioManager.playSfx('bt_click');
                            equipItem(slot, equipped ? undefined : item.id);
                          }}
                        >
                          <div className="ms-item-icon">
                            {item.iconPath ? (
                              <img src={resolveAssetUrl(item.iconPath)} alt={item.zhName || item.name} loading="lazy" decoding="async" />
                            ) : (
                              <span>✨</span>
                            )}
                          </div>
                          <div className="ms-item-name">{item.zhName || item.name}</div>
                        </button>
                      );
                    })}
                    {chunkedItems.hasMore && (
                      <div ref={chunkedItems.sentinelRef} style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 8 }}>
                        <button type="button" className="ms-btn" onClick={chunkedItems.showMore}>
                          加载更多 ({chunkedItems.visibleItems.length}/{chunkedItems.totalCount})
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          <div className="ms-shop-right">
            <div style={{ fontWeight: 700, fontSize: 13, textAlign: 'center', color: '#1e3a8a' }}>
              实时动态试衣间
            </div>
            <AvatarPreviewBox appearance={appearance} defaultPose={tab === 'chair' ? 'sit' : 'stand1'} />
            <button
              type="button"
              className="ms-btn primary"
              onClick={() => {
                audioManager.playSfx('bt_click');
                applyTransparentSet();
              }}
            >
              ✨ 一键装备全套透明装
            </button>
            <button
              type="button"
              className="ms-btn amber"
              onClick={() => {
                audioManager.playSfx('bt_click');
                setTab('presets');
              }}
            >
              💾 管理 8 槽位穿搭衣柜
            </button>
            <div style={{ fontSize: 11, color: '#64748b', lineHeight: 1.5 }}>
              提示：点击任意单品即刻试穿并实时同步到主城角色，无需结算付款。按 <b>C</b> 即可坐上所选椅子！
            </div>
            {tab === 'shield' && (
              <div style={{ fontSize: 11, color: '#0369a1', lineHeight: 1.45, background: '#f0f9ff', padding: '6px 8px', borderRadius: 6, border: '1px solid #bae6fd' }}>
                盾牌会在装备双手武器、弓、弩或拳套时自动隐藏，切换单手剑/短刀/法杖后即刻显现。
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
