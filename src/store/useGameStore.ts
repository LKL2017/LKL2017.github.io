import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AssetManifest, ItemCategory } from '../types/assets';
import type {
  ActiveModal,
  AvatarAppearance,
  AvatarEquips,
  FaceExpression,
  HairColorKey,
  JobId,
  MegaphoneMessage,
  OutfitPreset,
} from '../types/game';
import { HAIR_COLORS } from '../types/game';

export const TRANSPARENT_IDS = {
  cap: 1002186,
  cape: 1102039,
  shoes: 1072153,
  glove: 1082102,
  eyeAcc: 1022048,
  earring: 1032024,
} as const;

export interface GameState {
  // Boot & Manifest (not persisted)
  manifest: AssetManifest | null;
  assetsReady: boolean;
  assetsError: string | null;
  setManifest: (manifest: AssetManifest | null, error?: string | null) => void;

  // Player identity & appearance (persisted)
  playerName: string;
  job: JobId;
  appearance: AvatarAppearance;
  lastCoatId: number;
  lastPantsId: number;
  presets: OutfitPreset[];
  unlockedHairs: number[];
  unlockedFaces: number[];
  unlockedChairs: number[];
  unlockedItems: number[];
  gachaPullCount: number;

  // World & UI state
  currentMapId: number;
  currentMapBounds: {
    mapId: number;
    originX: number;
    originY: number;
    imgWidth: number;
    imgHeight: number;
  } | null;
  playerWorldPos: { x: number; y: number };
  isSitting: boolean;
  sitToggleSignal: number;
  expression: FaceExpression;
  expressionUntil: number;
  activeModal: ActiveModal;
  hudHidden: boolean;
  debugFootholds: boolean;

  // Crowd & Mob toggles
  botsEnabled: boolean;
  mobSpawnSignal: number;
  bossSpawnSignal: number;
  mobClearSignal: number;
  activeMobCount: number;

  // Audio
  bgmVolume: number;
  sfxVolume: number;
  muted: boolean;

  // Megaphones (not persisted)
  megaphones: MegaphoneMessage[];

  // Actions
  setPlayerName: (name: string) => void;
  setJob: (job: JobId) => void;
  setCurrentMapId: (mapId: number) => void;
  setCurrentMapBounds: (
    bounds: {
      mapId: number;
      originX: number;
      originY: number;
      imgWidth: number;
      imgHeight: number;
    } | null,
  ) => void;
  setPlayerWorldPos: (x: number, y: number) => void;
  setSitting: (sitting: boolean) => void;
  toggleSitting: () => void;
  triggerExpression: (expr: FaceExpression, durationMs?: number) => void;
  setActiveModal: (modal: ActiveModal) => void;
  toggleHudHidden: () => void;
  toggleDebugFootholds: () => void;
  setBotsEnabled: (enabled: boolean) => void;
  triggerMobSpawn: () => void;
  triggerBossSpawn: () => void;
  triggerMobClear: () => void;
  setActiveMobCount: (count: number) => void;

  // Appearance actions
  setSkinId: (skinId: number) => void;
  setHair: (hairId: number, unlock?: boolean) => void;
  setHairColor: (color: HairColorKey) => void;
  setFace: (faceId: number, unlock?: boolean) => void;
  equipItem: (slot: keyof AvatarEquips, itemId: number | undefined) => void;
  equipChair: (chairId: number | undefined) => void;
  equipPet: (petId: number | undefined) => void;
  applyTransparentSet: () => void;
  applyAppearance: (appearance: AvatarAppearance) => void;
  savePreset: (name: string) => void;
  deletePreset: (presetId: string) => void;
  unlockItem: (kind: 'hair' | 'face' | 'chair' | 'item', id: number) => boolean;
  incrementGachaPulls: (count: number) => void;
  pushMegaphone: (text: string, style?: 'blue' | 'red' | 'gold') => void;
  pruneMegaphones: () => void;

  // Audio actions
  setBgmVolume: (v: number) => void;
  setSfxVolume: (v: number) => void;
  toggleMuted: () => void;

  // Helper to sync default valid IDs once manifest loads
  syncDefaultsFromManifest: (manifest: AssetManifest) => void;
}

const DEFAULT_APPEARANCE: AvatarAppearance = {
  skinId: 2000,
  hairId: 30000,
  hairColor: 'black',
  faceId: 20000,
  equips: {
    coat: 1040002,
    pants: 1060002,
  },
  chairId: 3010000,
  petId: 5000054,
};

export function categoryToEquipSlot(
  category: ItemCategory,
  subCategory?: string,
): keyof AvatarEquips | null {
  switch (category) {
    case 'cap':
      return 'cap';
    case 'longcoat':
      return 'longcoat';
    case 'coat':
      return 'coat';
    case 'pants':
      return 'pants';
    case 'cape':
      return 'cape';
    case 'shoes':
      return 'shoes';
    case 'glove':
      return 'glove';
    case 'weapon':
      return 'weapon';
    case 'shield':
      return 'shield';
    case 'accessory': {
      const sub = (subCategory || '').toLowerCase();
      if (sub.includes('ear')) return 'earring';
      if (sub.includes('face')) return 'faceAcc';
      return 'eyeAcc';
    }
    default:
      return null;
  }
}

export const useGameStore = create<GameState>()(
  persist(
    (set, get) => ({
      manifest: null,
      assetsReady: false,
      assetsError: null,
      setManifest: (manifest, error = null) =>
        set({
          manifest,
          assetsReady: manifest !== null,
          assetsError: error,
        }),

      playerName: '枫叶旅人',
      job: 'thief',
      appearance: DEFAULT_APPEARANCE,
      lastCoatId: 1040002,
      lastPantsId: 1060002,
      presets: [],
      unlockedHairs: [30000],
      unlockedFaces: [20000],
      unlockedChairs: [3010000],
      unlockedItems: [],
      gachaPullCount: 0,

      currentMapId: 100000000,
      currentMapBounds: null,
      playerWorldPos: { x: 0, y: 0 },
      isSitting: false,
      sitToggleSignal: 0,
      expression: 'default',
      expressionUntil: 0,
      activeModal: 'none',
      hudHidden: false,
      debugFootholds: false,

      botsEnabled: true,
      mobSpawnSignal: 0,
      bossSpawnSignal: 0,
      mobClearSignal: 0,
      activeMobCount: 0,

      bgmVolume: 0.45,
      sfxVolume: 0.65,
      muted: false,

      megaphones: [],

      setPlayerName: (playerName) => set({ playerName: playerName.trim().slice(0, 14) || '枫叶旅人' }),
      setJob: (job) => set({ job }),
      setCurrentMapId: (currentMapId) => set({ currentMapId, isSitting: false }),
      setCurrentMapBounds: (currentMapBounds) => set({ currentMapBounds }),
      setPlayerWorldPos: (x, y) => set({ playerWorldPos: { x, y } }),
      setSitting: (isSitting) => set({ isSitting }),
      toggleSitting: () => set((s) => ({ sitToggleSignal: s.sitToggleSignal + 1 })),
      triggerExpression: (expression, durationMs = 3500) =>
        set({ expression, expressionUntil: Date.now() + durationMs }),
      setActiveModal: (activeModal) => set({ activeModal }),
      toggleHudHidden: () => set((s) => ({ hudHidden: !s.hudHidden })),
      toggleDebugFootholds: () => set((s) => ({ debugFootholds: !s.debugFootholds })),
      setBotsEnabled: (botsEnabled) => set({ botsEnabled }),
      triggerMobSpawn: () => set((s) => ({ mobSpawnSignal: s.mobSpawnSignal + 1 })),
      triggerBossSpawn: () => set((s) => ({ bossSpawnSignal: s.bossSpawnSignal + 1 })),
      triggerMobClear: () => set((s) => ({ mobClearSignal: s.mobClearSignal + 1 })),
      setActiveMobCount: (activeMobCount) => set({ activeMobCount }),

      setSkinId: (skinId) =>
        set((s) => ({ appearance: { ...s.appearance, skinId } })),

      setHair: (hairId, unlock = true) =>
        set((s) => {
          const nativeOffset = hairId % 10;
          const nativeColor =
            nativeOffset > 0
              ? HAIR_COLORS.find((c) => c.offset === nativeOffset)?.key
              : undefined;
          return {
            appearance: {
              ...s.appearance,
              hairId,
              ...(nativeColor ? { hairColor: nativeColor } : {}),
            },
            unlockedHairs:
              unlock && !s.unlockedHairs.includes(hairId)
                ? [...s.unlockedHairs, hairId]
                : s.unlockedHairs,
          };
        }),

      setHairColor: (hairColor) =>
        set((s) => ({ appearance: { ...s.appearance, hairColor } })),

      setFace: (faceId, unlock = true) =>
        set((s) => ({
          appearance: { ...s.appearance, faceId },
          unlockedFaces:
            unlock && !s.unlockedFaces.includes(faceId)
              ? [...s.unlockedFaces, faceId]
              : s.unlockedFaces,
        })),

      equipItem: (slot, itemId) =>
        set((s) => {
          const nextEquips: AvatarEquips = { ...s.appearance.equips };
          let nextLastCoat = s.lastCoatId ?? 1040002;
          let nextLastPants = s.lastPantsId ?? 1060002;

          const resolveValidFallback = (cat: 'coat' | 'pants', preferredId: number): number => {
            const list = s.manifest?.items[cat];
            if (!list || list.length === 0) return preferredId;
            return list.some((it) => it.id === preferredId) ? preferredId : list[0].id;
          };

          if (itemId === undefined) {
            delete nextEquips[slot];
          } else {
            nextEquips[slot] = itemId;
            // Overall (longcoat) visually replaces coat + pants; remember them so switching back never leaves the avatar half-dressed
            if (slot === 'longcoat') {
              if (nextEquips.coat !== undefined) nextLastCoat = nextEquips.coat;
              if (nextEquips.pants !== undefined) nextLastPants = nextEquips.pants;
              delete nextEquips.coat;
              delete nextEquips.pants;
            } else if (slot === 'coat') {
              nextLastCoat = itemId;
              delete nextEquips.longcoat;
              if (nextEquips.pants === undefined) {
                nextEquips.pants = resolveValidFallback('pants', nextLastPants);
              }
            } else if (slot === 'pants') {
              nextLastPants = itemId;
              delete nextEquips.longcoat;
              if (nextEquips.coat === undefined) {
                nextEquips.coat = resolveValidFallback('coat', nextLastCoat);
              }
            }
          }
          return {
            lastCoatId: nextLastCoat,
            lastPantsId: nextLastPants,
            appearance: { ...s.appearance, equips: nextEquips },
          };
        }),

      equipChair: (chairId) =>
        set((s) => ({
          appearance: { ...s.appearance, chairId },
          unlockedChairs:
            chairId && !s.unlockedChairs.includes(chairId)
              ? [...s.unlockedChairs, chairId]
              : s.unlockedChairs,
        })),

      equipPet: (petId) =>
        set((s) => ({
          appearance: { ...s.appearance, petId },
        })),

      applyTransparentSet: () => {
        const manifest = get().manifest;
        const hasItem = (cat: ItemCategory, id: number) =>
          !!manifest?.items[cat]?.some((x) => x.id === id);

        set((s) => {
          const nextEquips: AvatarEquips = { ...s.appearance.equips };
          if (hasItem('cap', TRANSPARENT_IDS.cap)) nextEquips.cap = TRANSPARENT_IDS.cap;
          else delete nextEquips.cap;
          if (hasItem('cape', TRANSPARENT_IDS.cape)) nextEquips.cape = TRANSPARENT_IDS.cape;
          else delete nextEquips.cape;
          if (hasItem('shoes', TRANSPARENT_IDS.shoes)) nextEquips.shoes = TRANSPARENT_IDS.shoes;
          else delete nextEquips.shoes;
          if (hasItem('glove', TRANSPARENT_IDS.glove)) nextEquips.glove = TRANSPARENT_IDS.glove;
          else delete nextEquips.glove;
          if (hasItem('accessory', TRANSPARENT_IDS.eyeAcc)) {
            nextEquips.eyeAcc = TRANSPARENT_IDS.eyeAcc;
          } else {
            delete nextEquips.eyeAcc;
          }
          if (hasItem('accessory', TRANSPARENT_IDS.earring)) {
            nextEquips.earring = TRANSPARENT_IDS.earring;
          } else {
            delete nextEquips.earring;
          }
          return { appearance: { ...s.appearance, equips: nextEquips } };
        });
      },

      applyAppearance: (appearance) =>
        set({
          appearance: {
            ...appearance,
            equips: { ...appearance.equips },
          },
        }),

      savePreset: (name) =>
        set((s) => {
          const trimmed = name.trim().slice(0, 16);
          let finalName = trimmed;
          if (!finalName) {
            const existingNames = new Set(s.presets.map((p) => p.name));
            let idx = s.presets.length + 1;
            while (existingNames.has(`穿搭方案 ${idx}`)) {
              idx++;
            }
            finalName = `穿搭方案 ${idx}`;
          }
          const preset: OutfitPreset = {
            id: `preset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: finalName,
            savedAt: Date.now(),
            appearance: {
              ...s.appearance,
              equips: { ...s.appearance.equips },
            },
          };
          const next = [preset, ...s.presets].slice(0, 8);
          return { presets: next };
        }),

      deletePreset: (presetId) =>
        set((s) => ({ presets: s.presets.filter((p) => p.id !== presetId) })),

      unlockItem: (kind, id) => {
        const s = get();
        if (kind === 'hair') {
          if (s.unlockedHairs.includes(id)) return false;
          set({ unlockedHairs: [...s.unlockedHairs, id] });
          return true;
        }
        if (kind === 'face') {
          if (s.unlockedFaces.includes(id)) return false;
          set({ unlockedFaces: [...s.unlockedFaces, id] });
          return true;
        }
        if (kind === 'chair') {
          if (s.unlockedChairs.includes(id)) return false;
          set({ unlockedChairs: [...s.unlockedChairs, id] });
          return true;
        }
        if (s.unlockedItems.includes(id)) return false;
        set({ unlockedItems: [...s.unlockedItems, id] });
        return true;
      },

      incrementGachaPulls: (count) =>
        set((s) => ({ gachaPullCount: s.gachaPullCount + count })),

      pushMegaphone: (text, style = 'blue') =>
        set((s) => ({
          megaphones: [
            ...s.megaphones.slice(-4),
            {
              id: `mega_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              text,
              style,
              createdAt: Date.now(),
            },
          ],
        })),

      pruneMegaphones: () =>
        set((s) => ({
          megaphones: s.megaphones.filter((m) => Date.now() - m.createdAt < 11000),
        })),

      setBgmVolume: (bgmVolume) => set({ bgmVolume: Math.max(0, Math.min(1, bgmVolume)) }),
      setSfxVolume: (sfxVolume) => set({ sfxVolume: Math.max(0, Math.min(1, sfxVolume)) }),
      toggleMuted: () => set((s) => ({ muted: !s.muted })),

      syncDefaultsFromManifest: (manifest) => {
        const s = get();
        const nextApp: AvatarAppearance = {
          ...s.appearance,
          equips: { ...s.appearance.equips },
        };

        if (manifest.skins.length > 0 && !manifest.skins.some((sk) => sk.id === nextApp.skinId)) {
          nextApp.skinId = manifest.skins[0].id;
        }
        const hairs = manifest.items.hair ?? [];
        if (hairs.length > 0 && !hairs.some((h) => h.id === nextApp.hairId)) {
          nextApp.hairId = hairs[0].id;
        }
        const faces = manifest.items.face ?? [];
        if (faces.length > 0 && !faces.some((f) => f.id === nextApp.faceId)) {
          nextApp.faceId = faces[0].id;
        }
        if (
          manifest.chairs.length > 0 &&
          (!nextApp.chairId || !manifest.chairs.some((c) => c.id === nextApp.chairId))
        ) {
          nextApp.chairId = manifest.chairs[0].id;
        }
        if (
          manifest.pets?.length &&
          nextApp.petId !== undefined &&
          !manifest.pets.some((p) => p.id === nextApp.petId)
        ) {
          nextApp.petId = manifest.pets[0].id;
        }
        let mapId = s.currentMapId;
        if (manifest.maps.length > 0 && !manifest.maps.some((m) => m.id === mapId)) {
          mapId = manifest.maps[0].id;
        }

        set({ appearance: nextApp, currentMapId: mapId });
      },
    }),
    {
      name: 'maplestory-079-nostalgia-v1',
      partialize: (state) => ({
        playerName: state.playerName,
        job: state.job,
        appearance: state.appearance,
        lastCoatId: state.lastCoatId,
        lastPantsId: state.lastPantsId,
        presets: state.presets,
        unlockedHairs: state.unlockedHairs,
        unlockedFaces: state.unlockedFaces,
        unlockedChairs: state.unlockedChairs,
        unlockedItems: state.unlockedItems,
        gachaPullCount: state.gachaPullCount,
        currentMapId: state.currentMapId,
        botsEnabled: state.botsEnabled,
        bgmVolume: state.bgmVolume,
        sfxVolume: state.sfxVolume,
        muted: state.muted,
      }),
    },
  ),
);
