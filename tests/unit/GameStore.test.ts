import { beforeEach, describe, expect, it } from 'vitest';
import { useGameStore } from '../../src/store/useGameStore';
import { useRuntimeStore } from '../../src/store/useRuntimeStore';
import type { AssetManifest } from '../../src/types/assets';
import { getRawStorageMap, getStorageSetItemCount, resetStorageSpy } from './setupStorage';

const TEST_MANIFEST: AssetManifest = {
  version: 'test',
  maps: [
    { id: 100000000, key: 'henesys', name: 'Henesys', zhName: '射手村', dataPath: '', imagePath: '' },
    { id: 101000000, key: 'ellinia', name: 'Ellinia', zhName: '魔法密林', dataPath: '', imagePath: '' },
  ],
  skins: [{ id: 2000, name: 'Light', zhName: '白皙', dataPath: '' }],
  items: {
    coat: [{ id: 1040002, name: 'Coat', metaPath: '' }],
    pants: [{ id: 1060002, name: 'Pants', metaPath: '' }],
    longcoat: [{ id: 1050018, name: 'Bathrobe', metaPath: '' }],
    cap: [{ id: 1002186, name: 'Transparent Hat', metaPath: '' }],
    cape: [{ id: 1102039, name: 'Transparent Cape', metaPath: '' }],
    shoes: [{ id: 1072153, name: 'Transparent Shoes', metaPath: '' }],
    glove: [{ id: 1082102, name: 'Transparent Glove', metaPath: '' }],
    accessory: [{ id: 1022048, name: 'Transparent Eye', metaPath: '' }],
  },
  chairs: [{ id: 3010000, name: 'Chair', metaPath: '' }],
};

describe('GameStore & RuntimeStore split', () => {
  beforeEach(() => {
    localStorage.clear();
    useGameStore.setState({
      playerName: '枫叶旅人',
      job: 'thief',
      appearance: {
        skinId: 2000,
        hairId: 30000,
        hairColor: 'black',
        faceId: 20000,
        equips: { coat: 1040002, pants: 1060002 },
        chairId: 3010000,
        petId: 5000054,
      },
      lastCoatId: 1040002,
      lastPantsId: 1060002,
      presets: [],
      unlockedHairs: [30000],
      unlockedFaces: [20000],
      unlockedChairs: [3010000],
      unlockedItems: [],
      gachaPullCount: 0,
      currentMapId: 100000000,
      botsEnabled: true,
      bgmVolume: 0.45,
      sfxVolume: 0.65,
      muted: false,
    });
    useRuntimeStore.setState({
      manifest: TEST_MANIFEST,
      assetsReady: true,
      assetsError: null,
      currentMapBounds: null,
      playerWorldPos: { x: 0, y: 0 },
      isSitting: false,
      sitToggleSignal: 0,
      expression: 'default',
      expressionUntil: 0,
      activeModal: 'none',
      hudHidden: false,
      debugFootholds: false,
      mobSpawnSignal: 0,
      bossSpawnSignal: 0,
      mobClearSignal: 0,
      activeMobCount: 0,
      megaphones: [],
    });
    resetStorageSpy();
  });

  it('enforces longcoat vs coat/pants mutual exclusion and restores previous coat/pants', () => {
    const store = useGameStore.getState();
    store.equipItem('longcoat', 1050018);
    let equips = useGameStore.getState().appearance.equips;
    expect(equips.longcoat).toBe(1050018);
    expect(equips.coat).toBeUndefined();
    expect(equips.pants).toBeUndefined();

    store.equipItem('coat', 1040002);
    equips = useGameStore.getState().appearance.equips;
    expect(equips.longcoat).toBeUndefined();
    expect(equips.coat).toBe(1040002);
    expect(equips.pants).toBe(1060002);
  });

  it('applies transparent set only for items present in manifest', () => {
    useGameStore.getState().equipItem('earring', 1032999);
    useGameStore.getState().applyTransparentSet();
    const equips = useGameStore.getState().appearance.equips;
    expect(equips.cap).toBe(1002186);
    expect(equips.cape).toBe(1102039);
    expect(equips.shoes).toBe(1072153);
    expect(equips.glove).toBe(1082102);
    expect(equips.eyeAcc).toBe(1022048);
    // Earring transparent ID 1032024 is absent from TEST_MANIFEST, so earring slot is cleared
    expect(equips.earring).toBeUndefined();
  });

  it('caps presets at 8 slots, trims to 16 chars, and prevents duplicate default names', () => {
    const store = useGameStore.getState();
    store.savePreset('   12345678901234567890   ');
    expect(useGameStore.getState().presets[0].name).toBe('1234567890123456');

    for (let i = 0; i < 9; i++) {
      store.savePreset('');
    }
    const presets = useGameStore.getState().presets;
    expect(presets).toHaveLength(8);
    const middleId = presets[3].id;
    store.deletePreset(middleId);
    store.savePreset('');
    const names = useGameStore.getState().presets.map((p) => p.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('deduplicates unlocks and syncs native hair dye offsets', () => {
    const store = useGameStore.getState();
    expect(store.unlockItem('hair', 30000)).toBe(false);
    expect(store.unlockItem('hair', 30021)).toBe(true);
    expect(store.unlockItem('hair', 30021)).toBe(false);

    store.setHair(30021);
    expect(useGameStore.getState().appearance.hairId).toBe(30021);
    expect(useGameStore.getState().appearance.hairColor).toBe('red');
  });

  it('resets runtime isSitting when changing map', () => {
    useRuntimeStore.getState().setSitting(true);
    expect(useRuntimeStore.getState().isSitting).toBe(true);
    useGameStore.getState().setCurrentMapId(101000000);
    expect(useRuntimeStore.getState().isSitting).toBe(false);
    expect(useGameStore.getState().currentMapId).toBe(101000000);
  });

  it('never writes localStorage when mutating useRuntimeStore, and persists only game fields for useGameStore', () => {
    resetStorageSpy();
    const rt = useRuntimeStore.getState();
    rt.setPlayerWorldPos(123, 456);
    rt.setActiveModal('cashshop');
    rt.setSitting(true);
    rt.toggleSitting();
    rt.triggerExpression('smile', 3500);
    rt.toggleHudHidden();
    rt.toggleDebugFootholds();
    rt.triggerMobSpawn();
    rt.triggerBossSpawn();
    rt.triggerMobClear();
    rt.setActiveMobCount(6);
    rt.pushMegaphone('hello world', 'gold');
    rt.pruneMegaphones();
    expect(getStorageSetItemCount()).toBe(0);

    const gs = useGameStore.getState();
    gs.setPlayerName('测试冒险家');
    gs.setBgmVolume(0.8);
    expect(getStorageSetItemCount()).toBe(2);

    const raw = getRawStorageMap().get('maplestory-079-nostalgia-v1');
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!) as { state: Record<string, unknown> };
    expect(parsed.state.playerName).toBe('测试冒险家');
    expect(parsed.state.bgmVolume).toBe(0.8);
    expect(parsed.state.playerWorldPos).toBeUndefined();
    expect(parsed.state.megaphones).toBeUndefined();
    expect(parsed.state.manifest).toBeUndefined();
    expect(parsed.state.activeModal).toBeUndefined();
  });
});
