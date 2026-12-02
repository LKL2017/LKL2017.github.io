import { useEffect, useMemo, useState } from 'react';
import { resolveAssetUrl } from '../engine/AssetLoader';
import { audioManager } from '../engine/AudioManager';
import { useChunkedList } from '../hooks/useChunkedList';
import { categoryToEquipSlot, useGameStore } from '../store/useGameStore';
import { useRuntimeStore, type WardrobeSection } from '../store/useRuntimeStore';
import type { ChairRarity, ItemCategory, ManifestItemEntry } from '../types/assets';
import { HAIR_COLORS, type AttackPose, type GachaReward } from '../types/game';

const SECTION_TABS: { key: WardrobeSection; label: string }[] = [
  { key: 'outfit', label: '👗 时装' },
  { key: 'weapon', label: '⚔️ 武器' },
  { key: 'salon', label: '✂️ 美发' },
  { key: 'chairpet', label: '🪑 椅宠' },
  { key: 'presets', label: '💾 预设' },
  { key: 'gacha', label: '🎰 扭蛋' },
];

type OutfitCat = Exclude<ItemCategory, 'hair' | 'face' | 'weapon' | 'shield'>;

const OUTFIT_CATS: { key: OutfitCat; label: string; closeUp?: boolean }[] = [
  { key: 'longcoat', label: '套服' },
  { key: 'cap', label: '帽子', closeUp: true },
  { key: 'coat', label: '上衣' },
  { key: 'pants', label: '下装' },
  { key: 'cape', label: '披风' },
  { key: 'shoes', label: '鞋子' },
  { key: 'glove', label: '手套' },
  { key: 'accessory', label: '饰品', closeUp: true },
];

type WeaponFilterKey =
  | 'all'
  | 'one_handed'
  | 'two_handed'
  | 'polearm'
  | 'bow'
  | 'claw'
  | 'staff'
  | 'shield';

const WEAPON_FILTERS: { key: WeaponFilterKey; label: string }[] = [
  { key: 'all', label: '全部武器' },
  { key: 'one_handed', label: '单手' },
  { key: 'two_handed', label: '双手' },
  { key: 'polearm', label: '长柄' },
  { key: 'bow', label: '弓弩' },
  { key: 'claw', label: '拳套' },
  { key: 'staff', label: '法杖' },
  { key: 'shield', label: '盾牌' },
];

const POSE_LABELS: Record<AttackPose, string> = {
  swingO1: '单手横挥',
  swingO2: '单手斜劈',
  swingO3: '单手上挑',
  stabO1: '突刺',
  swingT1: '双手重斩',
  swingT2: '双手下劈',
  swingT3: '双手横扫',
  swingP1: '长柄横扫',
  stabT1: '长枪直刺',
  shoot1: '拉弓射击',
  shoot2: '连弩狙击',
  proneStab: '趴地突刺',
};

const RARITY_LABELS: Record<ChairRarity, string> = {
  common: '经典',
  rare: '稀有',
  epic: '史诗',
  legendary: '传说绝版',
};

function matchesWeaponFilter(item: ManifestItemEntry, filter: WeaponFilterKey): boolean {
  if (filter === 'all') return true;
  const code =
    item.id >= 1300000 && item.id < 1700000
      ? Math.floor((item.id - 1000000) / 10000)
      : null;
  const sub = (item.subCategory || '').toLowerCase();

  switch (filter) {
    case 'one_handed':
      return (code !== null && [30, 31, 32, 33, 48].includes(code)) || sub.includes('one-handed') || sub.includes('dagger');
    case 'two_handed':
      return (code !== null && [40, 41, 42].includes(code)) || sub.includes('two-handed');
    case 'polearm':
      return (code !== null && [43, 44].includes(code)) || sub.includes('spear') || sub.includes('pole');
    case 'bow':
      return (code !== null && [45, 46, 49].includes(code)) || sub.includes('bow');
    case 'claw':
      return code === 47 || sub.includes('claw');
    case 'staff':
      return (code !== null && [37, 38].includes(code)) || sub.includes('wand') || sub.includes('staff');
    default:
      return true;
  }
}

export function MobileWardrobeSheet() {
  const isMobileMode = useRuntimeStore((s) => s.isMobileMode);
  const isLandscape = useRuntimeStore((s) => s.isMobileLandscape);
  const mobileDrawer = useRuntimeStore((s) => s.mobileDrawer);
  const setMobileDrawer = useRuntimeStore((s) => s.setMobileDrawer);
  const section = useRuntimeStore((s) => s.wardrobeSection);
  const setSection = useRuntimeStore((s) => s.setWardrobeSection);
  const setWardrobeFocusZoom = useRuntimeStore((s) => s.setWardrobeFocusZoom);
  const autoAttackDemo = useRuntimeStore((s) => s.autoAttackDemo);
  const setAutoAttackDemo = useRuntimeStore((s) => s.setAutoAttackDemo);
  const triggerStageAction = useRuntimeStore((s) => s.triggerStageAction);
  const isSitting = useRuntimeStore((s) => s.isSitting);
  const setSitting = useRuntimeStore((s) => s.setSitting);
  const toggleSitting = useRuntimeStore((s) => s.toggleSitting);
  const weaponSummary = useRuntimeStore((s) => s.weaponProfileSummary);
  const pushMegaphone = useRuntimeStore((s) => s.pushMegaphone);
  const manifest = useRuntimeStore((s) => s.manifest);

  const playerName = useGameStore((s) => s.playerName);
  const appearance = useGameStore((s) => s.appearance);
  const presets = useGameStore((s) => s.presets);
  const unlockedHairs = useGameStore((s) => s.unlockedHairs);
  const unlockedFaces = useGameStore((s) => s.unlockedFaces);
  const unlockedChairs = useGameStore((s) => s.unlockedChairs);
  const gachaPullCount = useGameStore((s) => s.gachaPullCount);

  const equipItem = useGameStore((s) => s.equipItem);
  const equipChair = useGameStore((s) => s.equipChair);
  const equipPet = useGameStore((s) => s.equipPet);
  const setHair = useGameStore((s) => s.setHair);
  const setHairColor = useGameStore((s) => s.setHairColor);
  const setFace = useGameStore((s) => s.setFace);
  const setSkinId = useGameStore((s) => s.setSkinId);
  const applyTransparentSet = useGameStore((s) => s.applyTransparentSet);
  const applyAppearance = useGameStore((s) => s.applyAppearance);
  const savePreset = useGameStore((s) => s.savePreset);
  const deletePreset = useGameStore((s) => s.deletePreset);
  const unlockItem = useGameStore((s) => s.unlockItem);
  const incrementGachaPulls = useGameStore((s) => s.incrementGachaPulls);

  const [expanded, setExpanded] = useState(false);
  const [outfitCat, setOutfitCat] = useState<OutfitCat>('longcoat');
  const [searchText, setSearchText] = useState('');
  const [weaponFilter, setWeaponFilter] = useState<WeaponFilterKey>('all');
  const [salonSub, setSalonSub] = useState<'hair' | 'face' | 'dye'>('hair');
  const [chairPetSub, setChairPetSub] = useState<'chair' | 'pet'>('chair');
  const [royalNotice, setRoyalNotice] = useState('');
  const [presetName, setPresetName] = useState('');
  const [gachaResults, setGachaResults] = useState<GachaReward[]>([]);

  const isOpen = isMobileMode && mobileDrawer === 'wardrobe';

  // Smart camera zoom matching the currently browsed body part & orientation
  useEffect(() => {
    if (!isOpen) {
      setWardrobeFocusZoom(null);
      return;
    }
    if (section === 'salon') {
      setWardrobeFocusZoom(isLandscape ? 1.42 : 1.9);
    } else if (section === 'chairpet') {
      setWardrobeFocusZoom(isLandscape ? 1.0 : 1.25);
    } else if (section === 'outfit') {
      const catMeta = OUTFIT_CATS.find((c) => c.key === outfitCat);
      setWardrobeFocusZoom(
        catMeta?.closeUp ? (isLandscape ? 1.4 : 1.85) : isLandscape ? 1.15 : 1.5,
      );
    } else {
      setWardrobeFocusZoom(isLandscape ? 1.12 : 1.42);
    }
  }, [isOpen, isLandscape, section, outfitCat, setWardrobeFocusZoom]);

  const outfitItems = useMemo(() => {
    const raw = manifest?.items[outfitCat] ?? [];
    const q = searchText.trim().toLowerCase();
    if (!q) return raw;
    return raw.filter(
      (it) =>
        (it.zhName && it.zhName.toLowerCase().includes(q)) ||
        it.name.toLowerCase().includes(q),
    );
  }, [manifest, outfitCat, searchText]);

  const weaponItems = useMemo(() => {
    if (weaponFilter === 'shield') {
      return manifest?.items.shield ?? [];
    }
    const raw = manifest?.items.weapon ?? [];
    return raw.filter((it) => matchesWeaponFilter(it, weaponFilter));
  }, [manifest, weaponFilter]);

  const hairs = manifest?.items.hair ?? [];
  const faces = manifest?.items.face ?? [];
  const skins = manifest?.skins ?? [];
  const chairs = manifest?.chairs ?? [];
  const pets = manifest?.pets ?? [];

  const chunkedOutfit = useChunkedList(outfitItems, `m_out_${outfitCat}_${searchText}`, 36);
  const chunkedWeapons = useChunkedList(weaponItems, `m_wp_${weaponFilter}`, 36);
  const chunkedHairs = useChunkedList(hairs, `m_hair_${salonSub}`, 36);
  const chunkedFaces = useChunkedList(faces, `m_face_${salonSub}`, 36);
  const chunkedChairs = useChunkedList(chairs, `m_chair_${chairPetSub}`, 36);
  const chunkedPets = useChunkedList(pets, `m_pet_${chairPetSub}`, 36);

  if (!isOpen) return null;

  const randomizeOutfit = () => {
    if (!manifest) return;
    audioManager.playSfx('gacha_open');
    const pick = <T,>(arr?: T[]): T | undefined =>
      arr && arr.length > 0 ? arr[Math.floor(Math.random() * arr.length)] : undefined;
    const useLongcoat = Math.random() < 0.65;
    const nextLongcoat = useLongcoat ? pick(manifest.items.longcoat)?.id : undefined;
    const nextCoat = !useLongcoat ? pick(manifest.items.coat)?.id : undefined;
    const nextPants = !useLongcoat ? pick(manifest.items.pants)?.id : undefined;
    const nextHair = pick(manifest.items.hair)?.id ?? appearance.hairId;
    const nextFace = pick(manifest.items.face)?.id ?? appearance.faceId;
    const nextColor = pick(HAIR_COLORS)?.key ?? appearance.hairColor;

    applyAppearance({
      ...appearance,
      hairId: nextHair,
      hairColor: nextColor,
      faceId: nextFace,
      equips: {
        cap: Math.random() < 0.7 ? pick(manifest.items.cap)?.id : undefined,
        longcoat: nextLongcoat,
        coat: nextCoat,
        pants: nextPants,
        cape: Math.random() < 0.75 ? pick(manifest.items.cape)?.id : undefined,
        shoes: pick(manifest.items.shoes)?.id,
        glove: Math.random() < 0.5 ? pick(manifest.items.glove)?.id : undefined,
        weapon: pick(manifest.items.weapon)?.id,
      },
    });
  };

  const rollRoyalSalon = (kind: 'hair' | 'face') => {
    audioManager.playSfx('gacha_open');
    if (kind === 'hair' && hairs.length > 0) {
      const chosen = hairs[Math.floor(Math.random() * hairs.length)];
      setHair(chosen.id, true);
      setRoyalNotice(`🎲 皇家理发：获得【${chosen.zhName || chosen.name}】`);
    } else if (kind === 'face' && faces.length > 0) {
      const chosen = faces[Math.floor(Math.random() * faces.length)];
      setFace(chosen.id, true);
      setRoyalNotice(`🎲 皇家整形：获得【${chosen.zhName || chosen.name}】`);
    }
  };

  const pullGacha = (times: number) => {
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
    if (chairs.length === 0 && equipPool.length === 0) return;

    audioManager.playSfx('gacha_open');
    const batch: GachaReward[] = [];
    for (let i = 0; i < times; i++) {
      const roll = Math.random();
      const rarity: ChairRarity =
        roll < 0.08 ? 'legendary' : roll < 0.28 ? 'epic' : roll < 0.6 ? 'rare' : 'common';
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
      }
    }
    incrementGachaPulls(times);
    setGachaResults(batch);
  };

  return (
    <div
      className={`ms-mobile-sheet ${expanded && !isLandscape ? 'expanded' : ''} ${isLandscape ? 'is-landscape' : ''}`}
      role="dialog"
      aria-modal="false"
      aria-label="移动试衣间与动作演示台"
    >
      {/* Floating Live-Stage Micro Toolbar above the Bottom Sheet */}
      <div className="ms-sheet-microbar" role="toolbar" aria-label="试衣舞台动作控制">
        <button
          type="button"
          className="ms-micro-btn attack"
          onClick={() => {
            navigator.vibrate?.(10);
            triggerStageAction('attack');
          }}
        >
          ⚔️ 试挥
        </button>
        <button
          type="button"
          className={`ms-micro-btn ${autoAttackDemo ? 'active' : ''}`}
          aria-pressed={autoAttackDemo}
          onClick={() => {
            audioManager.playSfx('bt_click');
            if (isSitting) setSitting(false);
            setAutoAttackDemo(!autoAttackDemo);
          }}
        >
          🔁 连招
        </button>
        <button
          type="button"
          className="ms-micro-btn skill"
          onClick={() => {
            navigator.vibrate?.(12);
            triggerStageAction('skill');
          }}
        >
          ✨ 技能
        </button>
        <button
          type="button"
          className="ms-micro-btn"
          aria-label="转身"
          onClick={() => {
            audioManager.playSfx('bt_click');
            triggerStageAction('flip');
          }}
        >
          🔄
        </button>
        <button
          type="button"
          className={`ms-micro-btn ${isSitting ? 'active' : ''}`}
          aria-label={isSitting ? '起身' : '坐椅'}
          aria-pressed={isSitting}
          onClick={() => {
            audioManager.playSfx('bt_click');
            setAutoAttackDemo(false);
            toggleSitting();
          }}
        >
          🪑
        </button>
      </div>

      {/* Sheet Header */}
      <div className="ms-sheet-header">
        {!isLandscape && (
          <button
            type="button"
            className="ms-sheet-expand-btn"
            aria-label={expanded ? '收起试衣间高度' : '展开试衣间高度'}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? '⌄ 收起' : '⌃ 展开'}
          </button>
        )}
        <div className="ms-sheet-title">🛍️ 零氪试衣间</div>
        <button
          type="button"
          className="ms-close-btn ms-touch-close"
          aria-label="关闭试衣间"
          onClick={() => {
            audioManager.playSfx('bt_click');
            setMobileDrawer('none');
          }}
        >
          ✕
        </button>
      </div>

      {/* Primary Section Tabs */}
      <div className="ms-sheet-tabs" role="tablist" aria-label="试衣间模块">
        {SECTION_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={section === t.key}
            className={`ms-sheet-tab ${section === t.key ? 'active' : ''}`}
            onClick={() => {
              audioManager.playSfx('tab_switch');
              setSection(t.key);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Section Content */}
      <div className="ms-sheet-body">
        {section === 'outfit' && (
          <>
            <div className="ms-sheet-subpills">
              {OUTFIT_CATS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className={`ms-subpill ${outfitCat === c.key ? 'active' : ''}`}
                  onClick={() => {
                    audioManager.playSfx('tab_switch');
                    setOutfitCat(c.key);
                  }}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <div className="ms-sheet-toolbar-row">
              <input
                type="search"
                className="ms-mobile-search"
                placeholder="搜索点装名称…"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                aria-label="搜索时装"
              />
              <button
                type="button"
                className="ms-btn primary ms-compact-touch"
                onClick={() => {
                  audioManager.playSfx('bt_click');
                  applyTransparentSet();
                }}
              >
                ✨ 透明装
              </button>
              <button
                type="button"
                className="ms-btn amber ms-compact-touch"
                onClick={randomizeOutfit}
              >
                🎲 随机
              </button>
            </div>
            <div className="ms-item-grid ms-mobile-grid">
              <button
                type="button"
                className="ms-item-card"
                onClick={() => {
                  audioManager.playSfx('bt_click');
                  if (outfitCat === 'accessory') {
                    equipItem('eyeAcc', undefined);
                    equipItem('faceAcc', undefined);
                    equipItem('earring', undefined);
                    return;
                  }
                  const slot = categoryToEquipSlot(outfitCat);
                  if (slot) equipItem(slot, undefined);
                }}
              >
                <div className="ms-item-icon">🚫</div>
                <div className="ms-item-name">卸下当前部位</div>
              </button>
              {chunkedOutfit.visibleItems.map((item) => {
                const slot = categoryToEquipSlot(outfitCat, item.subCategory);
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
                      navigator.vibrate?.(8);
                      equipItem(slot, equipped ? undefined : item.id);
                    }}
                  >
                    <div className="ms-item-icon">
                      {item.iconPath ? (
                        <img
                          src={resolveAssetUrl(item.iconPath)}
                          alt={item.zhName || item.name}
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        <span>✨</span>
                      )}
                    </div>
                    <div className="ms-item-name">{item.zhName || item.name}</div>
                  </button>
                );
              })}
              {chunkedOutfit.hasMore && (
                <div ref={chunkedOutfit.sentinelRef} style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 8 }}>
                  <button type="button" className="ms-btn ms-touch-btn" onClick={chunkedOutfit.showMore}>
                    加载更多 ({chunkedOutfit.visibleItems.length}/{chunkedOutfit.totalCount})
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        {section === 'weapon' && (
          <>
            <div className="ms-sheet-subpills">
              {WEAPON_FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  className={`ms-subpill ${weaponFilter === f.key ? 'active' : ''}`}
                  onClick={() => {
                    audioManager.playSfx('tab_switch');
                    setWeaponFilter(f.key);
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {weaponSummary && (
              <div className="ms-weapon-framework-bar">
                <div className="ms-weapon-fw-meta">
                  <span>
                    <b>{weaponSummary.label}</b> · 攻速 {weaponSummary.attackSpeed}
                    {!weaponSummary.shieldVisible ? ' · 盾牌自动隐藏' : ''}
                  </span>
                  <button
                    type="button"
                    className={`ms-subpill ${autoAttackDemo ? 'active' : ''}`}
                    onClick={() => {
                      if (isSitting) setSitting(false);
                      setAutoAttackDemo(!autoAttackDemo);
                    }}
                  >
                    {autoAttackDemo ? '⏸ 停止连招' : '🔁 自动连招'}
                  </button>
                </div>
                <div className="ms-weapon-pose-strip">
                  {weaponSummary.attackPoses.map((pose) => (
                    <button
                      key={pose}
                      type="button"
                      className="ms-pose-chip"
                      onClick={() => {
                        navigator.vibrate?.(8);
                        triggerStageAction('pose', pose);
                      }}
                    >
                      ▶ {POSE_LABELS[pose] ?? pose}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="ms-item-grid ms-mobile-grid">
              <button
                type="button"
                className="ms-item-card"
                onClick={() => {
                  audioManager.playSfx('bt_click');
                  equipItem(weaponFilter === 'shield' ? 'shield' : 'weapon', undefined);
                }}
              >
                <div className="ms-item-icon">🚫</div>
                <div className="ms-item-name">
                  {weaponFilter === 'shield' ? '卸下盾牌' : '空手（卸下武器）'}
                </div>
              </button>
              {chunkedWeapons.visibleItems.map((item) => {
                const slot = weaponFilter === 'shield' ? 'shield' : 'weapon';
                const equipped = appearance.equips[slot] === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={equipped}
                    className={`ms-item-card ${equipped ? 'equipped' : ''}`}
                    onClick={() => {
                      audioManager.playSfx('bt_click');
                      navigator.vibrate?.(8);
                      equipItem(slot, equipped ? undefined : item.id);
                    }}
                  >
                    <div className="ms-item-icon">
                      {item.iconPath ? (
                        <img
                          src={resolveAssetUrl(item.iconPath)}
                          alt={item.zhName || item.name}
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        <span>⚔️</span>
                      )}
                    </div>
                    <div className="ms-item-name">{item.zhName || item.name}</div>
                  </button>
                );
              })}
              {chunkedWeapons.hasMore && (
                <div ref={chunkedWeapons.sentinelRef} style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 8 }}>
                  <button type="button" className="ms-btn ms-touch-btn" onClick={chunkedWeapons.showMore}>
                    加载更多 ({chunkedWeapons.visibleItems.length}/{chunkedWeapons.totalCount})
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        {section === 'salon' && (
          <>
            <div className="ms-sheet-toolbar-row" style={{ justifyContent: 'space-between' }}>
              <div className="ms-sheet-toolbar-pills">
                <button
                  type="button"
                  className={`ms-subpill ${salonSub === 'hair' ? 'active' : ''}`}
                  onClick={() => setSalonSub('hair')}
                >
                  💇 发型 ({hairs.length})
                </button>
                <button
                  type="button"
                  className={`ms-subpill ${salonSub === 'face' ? 'active' : ''}`}
                  onClick={() => setSalonSub('face')}
                >
                  👀 脸型 ({faces.length})
                </button>
                <button
                  type="button"
                  className={`ms-subpill ${salonSub === 'dye' ? 'active' : ''}`}
                  onClick={() => setSalonSub('dye')}
                >
                  🎨 染发/肤色
                </button>
              </div>
              {salonSub !== 'dye' && (
                <button
                  type="button"
                  className="ms-btn amber ms-compact-touch"
                  onClick={() => rollRoyalSalon(salonSub)}
                >
                  🎟️ 皇家随机
                </button>
              )}
            </div>

            {royalNotice && (
              <div className="ms-mobile-notice">{royalNotice}</div>
            )}

            {salonSub === 'dye' ? (
              <div className="ms-mobile-dye-panel">
                <div>
                  <div className="ms-mobile-section-label">🎨 8 色染发剂</div>
                  <div className="ms-color-swatches">
                    {HAIR_COLORS.map((c) => (
                      <button
                        key={c.key}
                        type="button"
                        className={`ms-swatch ms-touch-swatch ${appearance.hairColor === c.key ? 'active' : ''}`}
                        style={{ background: c.hex }}
                        aria-label={`染发颜色：${c.label}`}
                        aria-pressed={appearance.hairColor === c.key}
                        onClick={() => {
                          audioManager.playSfx('bt_click');
                          setHairColor(c.key);
                        }}
                      />
                    ))}
                  </div>
                </div>
                {skins.length > 0 && (
                  <div>
                    <div className="ms-mobile-section-label">🧴 肤色护肤</div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {skins.map((sk) => (
                        <button
                          key={sk.id}
                          type="button"
                          className={`ms-btn ms-touch-btn ${appearance.skinId === sk.id ? 'amber' : ''}`}
                          onClick={() => {
                            audioManager.playSfx('bt_click');
                            setSkinId(sk.id);
                          }}
                        >
                          {sk.zhName || sk.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : salonSub === 'hair' ? (
              <div className="ms-item-grid ms-mobile-grid">
                {chunkedHairs.visibleItems.map((h) => {
                  const equipped = appearance.hairId === h.id;
                  const owned = unlockedHairs.includes(h.id);
                  return (
                    <button
                      key={h.id}
                      type="button"
                      aria-pressed={equipped}
                      className={`ms-item-card ${equipped ? 'equipped' : ''}`}
                      onClick={() => {
                        audioManager.playSfx('bt_click');
                        setHair(h.id, true);
                      }}
                    >
                      <div className="ms-item-icon">
                        {h.iconPath ? (
                          <img src={resolveAssetUrl(h.iconPath)} alt={h.zhName || h.name} loading="lazy" decoding="async" />
                        ) : (
                          <span>💇</span>
                        )}
                      </div>
                      <div className="ms-item-name">{h.zhName || h.name}</div>
                      {owned && <span style={{ fontSize: 10, color: '#16a34a', fontWeight: 700 }}>已收录</span>}
                    </button>
                  );
                })}
                {chunkedHairs.hasMore && (
                  <div ref={chunkedHairs.sentinelRef} style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 8 }}>
                    <button type="button" className="ms-btn ms-touch-btn" onClick={chunkedHairs.showMore}>
                      加载更多发型 ({chunkedHairs.visibleItems.length}/{chunkedHairs.totalCount})
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="ms-item-grid ms-mobile-grid">
                {chunkedFaces.visibleItems.map((f) => {
                  const equipped = appearance.faceId === f.id;
                  const owned = unlockedFaces.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={equipped}
                      className={`ms-item-card ${equipped ? 'equipped' : ''}`}
                      onClick={() => {
                        audioManager.playSfx('bt_click');
                        setFace(f.id, true);
                      }}
                    >
                      <div className="ms-item-icon">
                        {f.iconPath ? (
                          <img src={resolveAssetUrl(f.iconPath)} alt={f.zhName || f.name} loading="lazy" decoding="async" />
                        ) : (
                          <span>👀</span>
                        )}
                      </div>
                      <div className="ms-item-name">{f.zhName || f.name}</div>
                      {owned && <span style={{ fontSize: 10, color: '#16a34a', fontWeight: 700 }}>已收录</span>}
                    </button>
                  );
                })}
                {chunkedFaces.hasMore && (
                  <div ref={chunkedFaces.sentinelRef} style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 8 }}>
                    <button type="button" className="ms-btn ms-touch-btn" onClick={chunkedFaces.showMore}>
                      加载更多脸型 ({chunkedFaces.visibleItems.length}/{chunkedFaces.totalCount})
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {section === 'chairpet' && (
          <>
            <div className="ms-sheet-subpills">
              <button
                type="button"
                className={`ms-subpill ${chairPetSub === 'chair' ? 'active' : ''}`}
                onClick={() => setChairPetSub('chair')}
              >
                🪑 经典椅子 ({chairs.length})
              </button>
              <button
                type="button"
                className={`ms-subpill ${chairPetSub === 'pet' ? 'active' : ''}`}
                onClick={() => setChairPetSub('pet')}
              >
                🐾 跟随宠物 ({pets.length})
              </button>
            </div>
            {chairPetSub === 'chair' ? (
              <div className="ms-item-grid ms-mobile-grid">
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
                        setSitting(true);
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
                    <button type="button" className="ms-btn ms-touch-btn" onClick={chunkedChairs.showMore}>
                      加载更多椅子 ({chunkedChairs.visibleItems.length}/{chunkedChairs.totalCount})
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="ms-item-grid ms-mobile-grid">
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
                    <button type="button" className="ms-btn ms-touch-btn" onClick={chunkedPets.showMore}>
                      加载更多宠物 ({chunkedPets.visibleItems.length}/{chunkedPets.totalCount})
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {section === 'presets' && (
          <div className="ms-mobile-presets-pane">
            <div className="ms-sheet-toolbar-row">
              <input
                value={presetName}
                maxLength={16}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="命名当前穿搭方案…"
                className="ms-mobile-search"
                aria-label="穿搭方案名称"
              />
              <button
                type="button"
                className="ms-btn amber ms-touch-btn"
                onClick={() => {
                  audioManager.playSfx('bt_click');
                  savePreset(presetName);
                  setPresetName('');
                }}
              >
                保存 ({presets.length}/8)
              </button>
            </div>
            {presets.length === 0 ? (
              <div style={{ textAlign: 'center', color: '#64748b', padding: 24, fontSize: 13 }}>
                搭配好造型后点击「保存」，即可随时一键切换 8 套穿搭！
              </div>
            ) : (
              <div className="ms-mobile-preset-list">
                {presets.map((p) => (
                  <div key={p.id} className="ms-mobile-preset-card">
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>{p.name}</div>
                      <div style={{ fontSize: 11, color: '#64748b' }}>
                        {new Date(p.savedAt).toLocaleString()}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="ms-btn primary ms-touch-btn"
                        onClick={() => {
                          audioManager.playSfx('bt_click');
                          applyAppearance(p.appearance);
                        }}
                      >
                        换装
                      </button>
                      <button
                        type="button"
                        className="ms-btn danger ms-touch-btn"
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
        )}

        {section === 'gacha' && (
          <div className="ms-mobile-gacha-pane">
            <div className="ms-sheet-toolbar-row" style={{ justifyContent: 'space-between' }}>
              <span className="ms-mobile-gacha-stat">
                累计 {gachaPullCount} 抽 · 椅子 {unlockedChairs.length}/{chairs.length}
              </span>
              <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                <button type="button" className="ms-btn primary ms-compact-touch" onClick={() => pullGacha(1)}>
                  🎲 单抽
                </button>
                <button type="button" className="ms-btn amber ms-compact-touch" onClick={() => pullGacha(10)}>
                  ✨ 十连抽
                </button>
              </div>
            </div>
            {gachaResults.length === 0 ? (
              <div style={{ textAlign: 'center', color: '#64748b', padding: 24, fontSize: 13 }}>
                点击抽卡即刻获取绝版椅子与点装，点击结果卡片可直接试穿到上方舞台！
              </div>
            ) : (
              <div className="ms-item-grid ms-mobile-grid">
                {gachaResults.map((r, idx) => (
                  <button
                    key={`${r.id}_${idx}`}
                    type="button"
                    className={`ms-item-card ms-rarity-${r.rarity}`}
                    onClick={() => {
                      audioManager.playSfx('bt_click');
                      if (r.kind === 'chair') {
                        equipChair(r.id);
                        setSitting(true);
                      } else if (r.kind === 'item' && r.category) {
                        const slot = categoryToEquipSlot(r.category as ItemCategory, r.subCategory);
                        if (slot) equipItem(slot, r.id);
                      }
                    }}
                  >
                    <span style={{ fontSize: 10, fontWeight: 800 }}>
                      {RARITY_LABELS[r.rarity]} {r.isNew ? 'NEW' : ''}
                    </span>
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
        )}
      </div>
    </div>
  );
}
