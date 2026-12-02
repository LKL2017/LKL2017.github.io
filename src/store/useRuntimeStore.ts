import { create } from 'zustand';
import { detectMobileLandscape, detectMobileViewport } from '../hooks/useViewportMode';
import type { AssetManifest } from '../types/assets';
import type { ActiveModal, AttackPose, FaceExpression, MegaphoneMessage } from '../types/game';

export interface MapBoundsState {
  mapId: number;
  originX: number;
  originY: number;
  imgWidth: number;
  imgHeight: number;
}

export type MobileDrawer = 'none' | 'wardrobe' | 'more';
export type WardrobeSection = 'outfit' | 'weapon' | 'salon' | 'chairpet' | 'presets' | 'gacha';

export interface StageActionCommand {
  seq: number;
  kind: 'attack' | 'skill' | 'teleport' | 'flip' | 'pose';
  pose?: AttackPose;
}

export interface WeaponProfileSummary {
  archetype: string;
  label: string;
  attackPoses: AttackPose[];
  attackSpeed: number;
  shieldVisible: boolean;
}

export interface RuntimeState {
  // Boot & Manifest (not persisted)
  manifest: AssetManifest | null;
  assetsReady: boolean;
  assetsError: string | null;
  setManifest: (manifest: AssetManifest | null, error?: string | null) => void;

  // High-frequency & transient world/UI state (not persisted)
  currentMapBounds: MapBoundsState | null;
  playerWorldPos: { x: number; y: number };
  isSitting: boolean;
  sitToggleSignal: number;
  expression: FaceExpression;
  expressionUntil: number;
  activeModal: ActiveModal;
  hudHidden: boolean;
  debugFootholds: boolean;

  // Mobile showcase & touch state (not persisted)
  isMobileMode: boolean;
  isMobileLandscape: boolean;
  mobileDpadVisible: boolean;
  mobileBotsEnabled: boolean;
  mobileDrawer: MobileDrawer;
  wardrobeSection: WardrobeSection;
  wardrobeFocusZoom: number | null;
  stageZoom: number;
  autoAttackDemo: boolean;
  loadingLabel: string | null;
  skillCooldownRatio: number;
  weaponProfileSummary: WeaponProfileSummary | null;
  stageAction: StageActionCommand | null;

  // Mob signals & active count (not persisted)
  mobSpawnSignal: number;
  bossSpawnSignal: number;
  mobClearSignal: number;
  activeMobCount: number;

  // Megaphones (not persisted)
  megaphones: MegaphoneMessage[];

  // Actions
  setCurrentMapBounds: (bounds: MapBoundsState | null) => void;
  setPlayerWorldPos: (x: number, y: number) => void;
  setSitting: (sitting: boolean) => void;
  toggleSitting: () => void;
  triggerExpression: (expr: FaceExpression, durationMs?: number) => void;
  setActiveModal: (modal: ActiveModal) => void;
  toggleHudHidden: () => void;
  toggleDebugFootholds: () => void;

  // Mobile showcase actions
  setMobileMode: (mobile: boolean, landscape?: boolean) => void;
  setMobileDpadVisible: (visible: boolean) => void;
  setMobileBotsEnabled: (enabled: boolean) => void;
  setMobileDrawer: (drawer: MobileDrawer) => void;
  setWardrobeSection: (section: WardrobeSection) => void;
  setWardrobeFocusZoom: (zoom: number | null) => void;
  setStageZoom: (zoom: number) => void;
  setAutoAttackDemo: (enabled: boolean) => void;
  setLoadingLabel: (label: string | null) => void;
  setSkillCooldownRatio: (ratio: number) => void;
  setWeaponProfileSummary: (summary: WeaponProfileSummary | null) => void;
  triggerStageAction: (kind: StageActionCommand['kind'], pose?: AttackPose) => void;

  triggerMobSpawn: () => void;
  triggerBossSpawn: () => void;
  triggerMobClear: () => void;
  setActiveMobCount: (count: number) => void;
  pushMegaphone: (text: string, style?: 'blue' | 'red' | 'gold') => void;
  pruneMegaphones: () => void;
}

const initialMobile = detectMobileViewport();
const initialLandscape = detectMobileLandscape();

export const useRuntimeStore = create<RuntimeState>()((set) => ({
  manifest: null,
  assetsReady: false,
  assetsError: null,
  setManifest: (manifest, error = null) =>
    set({
      manifest,
      assetsReady: manifest !== null,
      assetsError: error,
    }),

  currentMapBounds: null,
  playerWorldPos: { x: 0, y: 0 },
  isSitting: false,
  sitToggleSignal: 0,
  expression: 'default',
  expressionUntil: 0,
  activeModal: 'none',
  hudHidden: false,
  debugFootholds: false,

  isMobileMode: initialMobile,
  isMobileLandscape: initialLandscape,
  mobileDpadVisible: true,
  mobileBotsEnabled: false,
  mobileDrawer: 'none',
  wardrobeSection: 'outfit',
  wardrobeFocusZoom: null,
  stageZoom: initialLandscape ? 1.15 : initialMobile ? 1.45 : 1,
  autoAttackDemo: false,
  loadingLabel: '正在加载场景资源…',
  skillCooldownRatio: 0,
  weaponProfileSummary: null,
  stageAction: null,

  mobSpawnSignal: 0,
  bossSpawnSignal: 0,
  mobClearSignal: 0,
  activeMobCount: 0,

  megaphones: [],

  setCurrentMapBounds: (currentMapBounds) => set({ currentMapBounds }),
  setPlayerWorldPos: (x, y) => set({ playerWorldPos: { x, y } }),
  setSitting: (isSitting) => set({ isSitting }),
  toggleSitting: () => set((s) => ({ sitToggleSignal: s.sitToggleSignal + 1 })),
  triggerExpression: (expression, durationMs = 3500) =>
    set({ expression, expressionUntil: Date.now() + durationMs }),
  setActiveModal: (activeModal) => set({ activeModal }),
  toggleHudHidden: () => set((s) => ({ hudHidden: !s.hudHidden })),
  toggleDebugFootholds: () => set((s) => ({ debugFootholds: !s.debugFootholds })),

  setMobileMode: (isMobileMode, isMobileLandscape = false) =>
    set((s) => {
      const nextLandscape = isMobileMode && isMobileLandscape;
      let nextZoom = s.stageZoom;
      if (!isMobileMode) {
        nextZoom = 1;
      } else if (nextLandscape && (s.stageZoom === 1 || Math.abs(s.stageZoom - 1.45) < 0.02)) {
        nextZoom = 1.15;
      } else if (!nextLandscape && (s.stageZoom === 1 || Math.abs(s.stageZoom - 1.15) < 0.02)) {
        nextZoom = 1.45;
      }
      return {
        isMobileMode,
        isMobileLandscape: nextLandscape,
        stageZoom: nextZoom,
        ...(isMobileMode ? {} : { mobileDrawer: 'none', wardrobeFocusZoom: null }),
      };
    }),
  setMobileDpadVisible: (mobileDpadVisible) => set({ mobileDpadVisible }),
  setMobileBotsEnabled: (mobileBotsEnabled) => set({ mobileBotsEnabled }),
  setMobileDrawer: (mobileDrawer) =>
    set((s) => ({
      mobileDrawer,
      ...(mobileDrawer !== 'wardrobe' ? { wardrobeFocusZoom: null, autoAttackDemo: false } : {}),
      ...(mobileDrawer !== 'none' ? {} : { wardrobeFocusZoom: s.wardrobeFocusZoom }),
    })),
  setWardrobeSection: (wardrobeSection) => set({ wardrobeSection }),
  setWardrobeFocusZoom: (wardrobeFocusZoom) => set({ wardrobeFocusZoom }),
  setStageZoom: (zoom) => set({ stageZoom: Math.max(0.85, Math.min(2.5, Number(zoom.toFixed(2)))) }),
  setAutoAttackDemo: (autoAttackDemo) => set({ autoAttackDemo }),
  setLoadingLabel: (loadingLabel) => set({ loadingLabel }),
  setSkillCooldownRatio: (skillCooldownRatio) => set({ skillCooldownRatio }),
  setWeaponProfileSummary: (weaponProfileSummary) => set({ weaponProfileSummary }),
  triggerStageAction: (kind, pose) =>
    set((s) => ({
      stageAction: {
        seq: (s.stageAction?.seq ?? 0) + 1,
        kind,
        pose,
      },
    })),

  triggerMobSpawn: () => set((s) => ({ mobSpawnSignal: s.mobSpawnSignal + 1 })),
  triggerBossSpawn: () => set((s) => ({ bossSpawnSignal: s.bossSpawnSignal + 1 })),
  triggerMobClear: () => set((s) => ({ mobClearSignal: s.mobClearSignal + 1 })),
  setActiveMobCount: (activeMobCount) => set({ activeMobCount }),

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
    set((s) => {
      const next = s.megaphones.filter((m) => Date.now() - m.createdAt < 11000);
      return next.length === s.megaphones.length ? s : { megaphones: next };
    }),
}));
