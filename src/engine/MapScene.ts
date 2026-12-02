import 'pixi.js/gif';
import { Application, Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import { GifSprite } from 'pixi.js/gif';
import { detectReducedMotion } from '../hooks/useViewportMode';
import { useGameStore } from '../store/useGameStore';
import { useRuntimeStore } from '../store/useRuntimeStore';
import type { MapData, MapTilesMeta } from '../types/assets';
import type { AttackPose } from '../types/game';
import { assetLoader, resolveRelativeToJson } from './AssetLoader';
import { audioManager } from './AudioManager';
import { FixedStepController } from './FixedStepLoop';
import { FootholdWorld, type PhysicsBody } from './FootholdPhysics';
import { InputManager } from './InputManager';
import { MapBackgroundRenderer } from './MapBackgroundLayer';
import { MobSpawnerSystem } from './MobSpawnerSystem';
import { NostalgiaBotSystem } from './NostalgiaBotSystem';
import { PaperDollRenderer } from './PaperDollRenderer';
import { PetFollowerSystem } from './PetFollowerSystem';
import { buildPixelChatBalloon, prewarmUiAtlas } from './PixelUiFactory';
import { AttackTimeline, type AttackTimelineEvent } from './sim/AttackTimeline';
import { SkillEffectSystem } from './SkillEffectSystem';
import { canShowShield } from './WeaponFramework';

const ARCHETYPE_LABELS: Record<string, string> = {
  one_handed_melee: '单手近战',
  magic_staff: '魔法杖类',
  two_handed_melee: '双手重武',
  polearm_spear: '长柄枪矛',
  bow: '弓箭远程',
  crossbow: '弩箭远程',
  claw: '飞侠拳套',
  unarmed: '徒手动作',
};

/**
 * Fallback sandbox map used ONLY when offline assets have not yet been merged
 * into public/assets/ — lets the skeleton boot and verify physics, UI, bots,
 * sitting, and Mac keybindings immediately.
 */
function createFallbackMapData(mapId: number): MapData {
  const names: Record<number, { name: string; zhName: string }> = {
    100000000: { name: 'Henesys', zhName: '射手村' },
    101000000: { name: 'Ellinia', zhName: '魔法密林' },
    104000000: { name: 'Lith Harbor', zhName: '明珠港' },
    200000000: { name: 'Orbis', zhName: '天空之城' },
    220000000: { name: 'Ludibrium', zhName: '玩具城' },
  };
  const meta = names[mapId] ?? names[100000000];
  return {
    id: mapId,
    name: meta.name,
    zhName: meta.zhName,
    bounds: { originX: 900, originY: 560, width: 1800, height: 820 },
    footholds: [
      { id: 1, prev: 0, next: 2, x1: -820, y1: 120, x2: -220, y2: 120 },
      { id: 2, prev: 1, next: 3, x1: -220, y1: 120, x2: 220, y2: 90 }, // gentle nostalgic slope!
      { id: 3, prev: 2, next: 0, x1: 220, y1: 90, x2: 820, y2: 90 },
      { id: 4, prev: 0, next: 0, x1: -500, y1: -40, x2: -120, y2: -40 },
      { id: 5, prev: 0, next: 0, x1: 140, y1: -80, x2: 560, y2: -80 },
      { id: 6, prev: 0, next: 0, x1: -160, y1: -210, x2: 200, y2: -210 },
    ],
    ladderRopes: [
      { x: -300, y1: -40, y2: 120, isLadder: true },
      { x: 180, y1: -210, y2: -80, isLadder: false },
    ],
    portals: [{ portalName: 'sp', toName: '', type: 0, toMap: 999999999, x: 0, y: 100 }],
    npcs: [],
  };
}

export class MapScene {
  private app: Application;
  private hostEl: HTMLElement;
  private worldContainer = new Container();
  private mapBgLayer = new Container();
  private debugLayer = new Container();
  private portalLayer = new Container();
  private npcLayer = new Container();
  private playerLayer = new Container();
  private parallaxBack = new MapBackgroundRenderer();
  private transitionOverlay = new Graphics();

  private bots = new NostalgiaBotSystem();
  private mobs: MobSpawnerSystem;
  private pet = new PetFollowerSystem();
  private skills = new SkillEffectSystem();
  private input: InputManager;

  private world: FootholdWorld | null = null;
  private currentMapData: MapData | null = null;
  private playerDoll: PaperDollRenderer | null = null;
  private fixedLoop = new FixedStepController();
  private attackTimeline = new AttackTimeline();
  private prevPlayerPos = { x: 0, y: 0 };
  private playerBody: PhysicsBody = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    facing: -1,
    onGround: false,
    footholdId: null,
    onLadder: null,
    dropThroughUntil: 0,
    ladderCooldownUntil: 0,
    airJumpsUsed: 0,
  };

  private skillCooldownMs = 0;
  private teleportCooldownMs = 0;
  private portalCooldownMs = 0;
  private alertUntilMs = 0;
  private ladderVisualOffsetX = 0;
  private fadeAlpha = 0;
  private fadeTarget = 0;
  private fadeRate = 0;
  private fadeOverlayW = 0;
  private fadeOverlayH = 0;
  private fadeResolvers: (() => void)[] = [];
  private isWarping = false;
  private activePortals: {
    wx: number;
    wy: number;
    sprite: Sprite | null;
    hint: Container;
  }[] = [];
  private portalFrames: { tex: Texture; origin: { x: number; y: number }; delay: number }[] = [];
  private portalFrameIdx = 0;
  private portalElapsedMs = 0;
  private camX = 0;
  private camY = 0;
  private lastPosSyncMs = 0;
  private lastSyncedWorldX = Number.NaN;
  private lastSyncedWorldY = Number.NaN;
  private wildRespawnTimerMs = 0;
  private activeNpcBubbles: { node: Container; remainingMs: number }[] = [];
  private mapLoadVersion = 0;
  private destroyed = false;
  private unsubscribers: (() => void)[] = [];
  private maxTextureSize = 4096;
  private activeTilesMeta: MapTilesMeta | null = null;
  private activeTileMapId = 0;
  private tileSprites = new Map<string, Sprite>();
  private tileLoading = new Set<string>();
  private loadedTilePaths = new Set<string>();
  private activeBgPaths: string[] = [];
  private currentZoom = 1;
  private autoDemoPauseMs = 0;
  private lastSkillRatio = -1;
  private lastWeaponSummaryKey = '';
  private combatProjectilesWarmed = false;
  private visibilityHandler: (() => void) | null = null;

  constructor(hostEl: HTMLElement) {
    this.hostEl = hostEl;
    this.app = new Application();
    this.mobs = new MobSpawnerSystem((count) => {
      useRuntimeStore.getState().setActiveMobCount(count);
    });
    this.input = new InputManager({
      isBlocked: () => {
        const r = useRuntimeStore.getState();
        return r.activeModal !== 'none' || r.mobileDrawer === 'more';
      },
      onToggleHud: () => useRuntimeStore.getState().toggleHudHidden(),
      onToggleDebug: () => useRuntimeStore.getState().toggleDebugFootholds(),
      onToggleWorldMap: () => {
        const r = useRuntimeStore.getState();
        if (r.activeModal === 'worldmap') {
          audioManager.playSfx('bt_click');
          r.setActiveModal('none');
        } else if (r.activeModal === 'none') {
          audioManager.playSfx('bt_click');
          r.setActiveModal('worldmap');
        }
      },
      onEscapeModal: () => {
        const r = useRuntimeStore.getState();
        if (r.activeModal !== 'none') {
          audioManager.playSfx('bt_click');
          r.setActiveModal('none');
        } else if (r.mobileDrawer !== 'none') {
          audioManager.playSfx('bt_click');
          r.setMobileDrawer('none');
        }
      },
    });
  }

  setVirtualKey(code: string, pressed: boolean): void {
    this.input.setVirtualKey(code, pressed);
  }

  triggerVirtualKey(code: string): void {
    this.input.triggerVirtualKey(code);
  }

  async init(): Promise<void> {
    const runtimeInit = useRuntimeStore.getState();
    const isMobile = runtimeInit.isMobileMode;
    const dpr = window.devicePixelRatio || 1;
    const devMem = (navigator as { deviceMemory?: number }).deviceMemory;
    const maxRes = isMobile && typeof devMem === 'number' && devMem <= 4 ? 1.5 : 2;

    await this.app.init({
      resizeTo: this.hostEl,
      background: '#1a273a',
      antialias: false,
      autoDensity: true,
      resolution: Math.min(dpr, maxRes),
      preference: 'webgl',
    });

    if (this.destroyed) {
      this.app.destroy({ removeView: true }, { children: true });
      return;
    }

    const gl = (this.app.renderer as { gl?: WebGLRenderingContext | WebGL2RenderingContext } | undefined)?.gl;
    if (gl) {
      try {
        const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
        if (typeof maxTex === 'number' && maxTex > 0) {
          this.maxTextureSize = maxTex;
        }
      } catch {
        // fallback 4096
      }
    }

    this.hostEl.appendChild(this.app.canvas);
    if (!isMobile) {
      this.app.renderer.events.cursorStyles.default = "url('/assets/ui/cursor_idle.png') 0 3, auto";
      this.app.renderer.events.cursorStyles.pointer = "url('/assets/ui/cursor_hover.png') 3 6, pointer";
    }

    this.worldContainer.addChild(
      this.mapBgLayer,
      this.portalLayer,
      this.npcLayer,
      this.bots.layer,
      this.mobs.layer,
      this.pet.layer,
      this.playerLayer,
      this.skills.layer,
      this.debugLayer,
    );
    this.transitionOverlay.visible = false;
    this.transitionOverlay.alpha = 0;
    this.app.stage.addChild(
      this.parallaxBack.backContainer,
      this.worldContainer,
      this.parallaxBack.frontContainer,
      this.transitionOverlay,
    );

    // Create main player doll
    const state = useGameStore.getState();
    const runtime = useRuntimeStore.getState();
    this.currentZoom = runtime.isMobileMode ? runtime.stageZoom : 1;
    this.playerDoll = new PaperDollRenderer(
      state.appearance,
      state.playerName,
      runtime.isMobileMode ? 'mobile-showcase' : 'player',
    );
    this.playerLayer.addChild(this.playerDoll.root);

    // Sync initial volumes & bot visibility
    audioManager.setVolumes(state.bgmVolume, state.sfxVolume, state.muted);
    const effectiveBots = runtime.isMobileMode ? runtime.mobileBotsEnabled : state.botsEnabled;
    this.bots.setEnabled(effectiveBots);
    this.debugLayer.visible = runtime.debugFootholds;

    // Bind Zustand store subscriptions & preload essential assets without blocking map boot
    prewarmUiAtlas();
    if (!runtime.isMobileMode) {
      this.skills.prewarmCombatProjectiles();
      this.combatProjectilesWarmed = true;
    }
    this.skills.prewarmSkillEffects(state.job);
    void this.pet.setPet(state.appearance.petId);
    void this.prewarmPortalFrames();
    this.bindStoreSubscriptions();
    this.input.attach();

    this.visibilityHandler = () => {
      if (!this.app.renderer) return;
      if (document.hidden) {
        this.app.ticker.stop();
        audioManager.pauseBgm();
      } else {
        this.app.ticker.start();
        audioManager.resumeBgm();
      }
    };
    document.addEventListener('visibilitychange', this.visibilityHandler);

    // Load initial map
    await this.loadMap(state.currentMapId);

    // Start frame loop
    this.app.ticker.add(this.onTick);
  }

  private syncPlayerWorldPos(x: number, y: number, force = false): void {
    if (
      !force &&
      Math.abs(x - this.lastSyncedWorldX) <= 0.5 &&
      Math.abs(y - this.lastSyncedWorldY) <= 0.5
    ) {
      return;
    }
    this.lastSyncedWorldX = x;
    this.lastSyncedWorldY = y;
    useRuntimeStore.getState().setPlayerWorldPos(x, y);
  }

  private bindStoreSubscriptions(): void {
    const initGame = useGameStore.getState();
    let prevMapId = initGame.currentMapId;
    let prevJob = initGame.job;
    let prevAppearance = initGame.appearance;
    let prevName = initGame.playerName;
    let prevBotsEnabled = initGame.botsEnabled;
    let prevBgmVol = initGame.bgmVolume;
    let prevSfxVol = initGame.sfxVolume;
    let prevMuted = initGame.muted;

    const unsubGame = useGameStore.subscribe((s) => {
      if (s.currentMapId !== prevMapId) {
        prevMapId = s.currentMapId;
        void this.loadMap(s.currentMapId);
      }

      if (s.job !== prevJob) {
        prevJob = s.job;
        this.skills.prewarmSkillEffects(s.job);
      }

      if (s.appearance !== prevAppearance) {
        const prevPetId = prevAppearance.petId;
        const prevWeaponId = prevAppearance.equips.weapon;
        prevAppearance = s.appearance;
        if (s.appearance.equips.weapon !== prevWeaponId) {
          this.attackTimeline.resetCycle();
        }
        this.playerDoll?.setAppearance(s.appearance);
        if (useRuntimeStore.getState().isMobileMode) {
          void assetLoader.evictOldItemTextures(220, this.playerDoll?.getActiveAssetUrls());
        }
        if (s.appearance.petId !== prevPetId) {
          void this.pet.setPet(s.appearance.petId);
          if (this.world && s.appearance.petId) {
            this.pet.snapToPlayer(this.world, this.playerBody.x, this.playerBody.y, this.playerBody.facing);
          }
        }
        if (this.world) {
          const p = this.world.worldToPixel(this.playerBody.x, this.playerBody.y);
          this.skills.spawnOutfitSparkle(p.x, p.y);
        }
        this.bots.reactToPlayer('outfit', this.playerBody.x, this.playerBody.y);
      }

      if (s.playerName !== prevName) {
        prevName = s.playerName;
        this.playerDoll?.setDisplayName(s.playerName, false);
      }

      if (s.botsEnabled !== prevBotsEnabled) {
        prevBotsEnabled = s.botsEnabled;
        const r = useRuntimeStore.getState();
        if (!r.isMobileMode) {
          this.bots.setEnabled(s.botsEnabled);
        }
      }

      if (s.bgmVolume !== prevBgmVol || s.sfxVolume !== prevSfxVol || s.muted !== prevMuted) {
        prevBgmVol = s.bgmVolume;
        prevSfxVol = s.sfxVolume;
        prevMuted = s.muted;
        audioManager.setVolumes(s.bgmVolume, s.sfxVolume, s.muted);
      }
    });

    const initRuntime = useRuntimeStore.getState();
    let prevDebug = initRuntime.debugFootholds;
    let prevModal = initRuntime.activeModal;
    let prevDrawer = initRuntime.mobileDrawer;
    let prevSitSig = initRuntime.sitToggleSignal;
    let prevMobSig = initRuntime.mobSpawnSignal;
    let prevBossSig = initRuntime.bossSpawnSignal;
    let prevClearSig = initRuntime.mobClearSignal;
    let prevMobileMode = initRuntime.isMobileMode;
    let prevMobileBots = initRuntime.mobileBotsEnabled;
    let prevDpadVisible = initRuntime.mobileDpadVisible;
    let prevStageActionSeq = initRuntime.stageAction?.seq ?? 0;

    const unsubRuntime = useRuntimeStore.subscribe((r) => {
      if (r.debugFootholds !== prevDebug) {
        prevDebug = r.debugFootholds;
        this.debugLayer.visible = r.debugFootholds;
      }

      if (r.isMobileMode !== prevMobileMode || r.mobileBotsEnabled !== prevMobileBots) {
        prevMobileMode = r.isMobileMode;
        prevMobileBots = r.mobileBotsEnabled;
        const effectiveBots = r.isMobileMode ? r.mobileBotsEnabled : useGameStore.getState().botsEnabled;
        this.bots.setEnabled(effectiveBots);
        this.playerDoll?.setPrewarmProfile(r.isMobileMode ? 'mobile-showcase' : 'player');
      }

      if (r.mobileDpadVisible !== prevDpadVisible) {
        prevDpadVisible = r.mobileDpadVisible;
        if (!r.mobileDpadVisible) {
          this.input.clearVirtualKeys();
        }
      }

      // Switch to Cash Shop BGM when opening Cash Shop or Mobile Wardrobe
      if (r.activeModal !== prevModal || r.mobileDrawer !== prevDrawer) {
        const wasShop = prevModal === 'cashshop' || prevDrawer === 'wardrobe';
        const isShop = r.activeModal === 'cashshop' || r.mobileDrawer === 'wardrobe';
        prevModal = r.activeModal;
        prevDrawer = r.mobileDrawer;
        if (isShop && !wasShop) {
          const shopBgm = r.manifest?.audio?.bgm?.cashshop;
          if (shopBgm) void audioManager.playBgm(shopBgm);
        } else if (wasShop && !isShop) {
          const curMapId = useGameStore.getState().currentMapId;
          const mapEntry = r.manifest?.maps.find((m) => m.id === curMapId);
          if (mapEntry?.bgmPath) void audioManager.playBgm(mapEntry.bgmPath);
        }
      }

      if (r.stageAction && r.stageAction.seq !== prevStageActionSeq) {
        prevStageActionSeq = r.stageAction.seq;
        this.handleStageAction(r.stageAction.kind, r.stageAction.pose);
      }

      if (r.sitToggleSignal !== prevSitSig) {
        prevSitSig = r.sitToggleSignal;
        this.tryToggleSitting();
      }

      if (r.mobSpawnSignal !== prevMobSig) {
        prevMobSig = r.mobSpawnSignal;
        if (this.world) {
          void this.mobs.spawnPack(
            this.world,
            r.manifest,
            this.playerBody.x,
            this.playerBody.y,
            false,
          );
        }
      }

      if (r.bossSpawnSignal !== prevBossSig) {
        prevBossSig = r.bossSpawnSignal;
        if (this.world) {
          void this.mobs.spawnPack(
            this.world,
            r.manifest,
            this.playerBody.x,
            this.playerBody.y,
            true,
          );
        }
      }

      if (r.mobClearSignal !== prevClearSig) {
        prevClearSig = r.mobClearSignal;
        this.mobs.clear();
      }
    });

    this.unsubscribers.push(unsubGame, unsubRuntime);
  }

  private clearNpcLayer(): void {
    this.activeNpcBubbles = [];
    for (const holder of [...this.npcLayer.children]) {
      if (holder instanceof Container) {
        for (const child of [...holder.children]) {
          if (child instanceof GifSprite) {
            holder.removeChild(child);
            child.destroy(false);
          }
        }
        holder.destroy({ children: true, texture: false, textureSource: false });
      }
    }
    this.npcLayer.removeChildren();
  }

  private flushFadeResolvers(): void {
    const list = this.fadeResolvers;
    this.fadeResolvers = [];
    for (const resolve of list) resolve();
  }

  private syncTransitionOverlay(): void {
    if (this.fadeAlpha <= 0.005) {
      this.transitionOverlay.visible = false;
      this.transitionOverlay.alpha = 0;
      return;
    }
    const w = Math.max(1, this.app.screen.width);
    const h = Math.max(1, this.app.screen.height);
    if (w !== this.fadeOverlayW || h !== this.fadeOverlayH) {
      this.fadeOverlayW = w;
      this.fadeOverlayH = h;
      this.transitionOverlay.clear().rect(0, 0, w, h).fill(0x05080f);
    }
    this.transitionOverlay.visible = true;
    this.transitionOverlay.alpha = Math.min(1, Math.max(0, this.fadeAlpha));
  }

  private stepFade(deltaMs: number): void {
    if (this.fadeRate === 0) return;
    this.fadeAlpha += this.fadeRate * deltaMs;
    const done =
      (this.fadeRate > 0 && this.fadeAlpha >= this.fadeTarget) ||
      (this.fadeRate < 0 && this.fadeAlpha <= this.fadeTarget);
    if (done) {
      this.fadeAlpha = this.fadeTarget;
      this.fadeRate = 0;
      this.syncTransitionOverlay();
      this.flushFadeResolvers();
      return;
    }
    this.syncTransitionOverlay();
  }

  private fadeTo(target: number, durationMs: number): Promise<void> {
    this.flushFadeResolvers();
    if (this.destroyed || durationMs <= 0 || Math.abs(this.fadeAlpha - target) < 0.01) {
      this.fadeAlpha = target;
      this.fadeTarget = target;
      this.fadeRate = 0;
      this.syncTransitionOverlay();
      return Promise.resolve();
    }
    this.fadeTarget = target;
    this.fadeRate = (target - this.fadeAlpha) / durationMs;
    this.syncTransitionOverlay();
    return new Promise((resolve) => {
      this.fadeResolvers.push(resolve);
    });
  }

  private handleStageAction(
    kind: 'attack' | 'skill' | 'teleport' | 'flip' | 'pose',
    pose?: AttackPose,
  ): void {
    if (this.destroyed || !this.world || !this.playerDoll) return;
    const runtime = useRuntimeStore.getState();
    const state = useGameStore.getState();

    if (kind === 'flip') {
      this.playerBody.facing = this.playerBody.facing === -1 ? 1 : -1;
      this.playerDoll.setFacing(this.playerBody.facing);
      return;
    }

    if (runtime.isSitting) {
      runtime.setSitting(false);
    }

    if (kind === 'attack') {
      this.input.triggerVirtualKey('KeyX');
    } else if (kind === 'skill') {
      this.input.triggerVirtualKey('KeyW');
    } else if (kind === 'teleport') {
      this.input.triggerVirtualKey('KeyQ');
    } else if (kind === 'pose' && pose) {
      if (this.playerBody.onLadder || this.isWarping) return;
      const weaponProfile = this.playerDoll.getWeaponProfile();
      this.alertUntilMs = this.fixedLoop.simTimeMs + 3500;
      const startEvents = this.attackTimeline.startAttack({
        profile: weaponProfile,
        job: state.job,
        pose,
        isProne: pose === 'proneStab',
        force: true,
        resolveFrameDelays: (p) => this.playerDoll!.getBodyFrameDelays(p),
      });
      this.handleAttackTimelineEvents(startEvents);
    }
  }

  private syncWeaponSummary(): void {
    if (!this.playerDoll) return;
    const wp = this.playerDoll.getWeaponProfile();
    const shieldVisible = canShowShield(wp);
    const key = `${wp.archetype}:${wp.attackSpeed}:${wp.attackPoses.join(',')}:${shieldVisible}`;
    if (key === this.lastWeaponSummaryKey) return;
    this.lastWeaponSummaryKey = key;
    useRuntimeStore.getState().setWeaponProfileSummary({
      archetype: wp.archetype,
      label: ARCHETYPE_LABELS[wp.archetype] ?? wp.archetype,
      attackPoses: [...wp.attackPoses],
      attackSpeed: wp.attackSpeed,
      shieldVisible,
    });
  }

  private async updateVisibleMapTiles(loadVersion: number): Promise<void> {
    if (
      this.destroyed ||
      loadVersion !== this.mapLoadVersion ||
      !this.activeTilesMeta ||
      !this.world ||
      !this.app.renderer
    ) {
      return;
    }
    const meta = this.activeTilesMeta;
    const mapId = this.activeTileMapId;
    const zoom = Math.max(0.5, this.currentZoom);
    const viewW = Math.max(1, this.app.screen.width);
    const viewH = Math.max(1, this.app.screen.height);

    // Visible rectangle in map pixel coordinates + 256px margin
    const margin = 256;
    const left = -this.worldContainer.x / zoom - margin;
    const top = -this.worldContainer.y / zoom - margin;
    const right = left + viewW / zoom + margin * 2;
    const bottom = top + viewH / zoom + margin * 2;

    const toLoad = meta.tiles.filter((tile) => {
      if (this.tileSprites.has(tile.file) || this.tileLoading.has(tile.file)) return false;
      return (
        tile.x < right &&
        tile.x + tile.w > left &&
        tile.y < bottom &&
        tile.y + tile.h > top
      );
    });

    if (toLoad.length === 0) return;

    await Promise.all(
      toLoad.map(async (tile) => {
        this.tileLoading.add(tile.file);
        const tex = await assetLoader.loadTexture(tile.file);
        this.tileLoading.delete(tile.file);
        if (
          this.destroyed ||
          loadVersion !== this.mapLoadVersion ||
          this.activeTileMapId !== mapId ||
          !tex
        ) {
          return;
        }
        if (this.tileSprites.has(tile.file)) return;
        const sp = new Sprite(tex);
        sp.x = tile.x;
        sp.y = tile.y;
        this.mapBgLayer.addChild(sp);
        this.tileSprites.set(tile.file, sp);
        this.loadedTilePaths.add(tile.file);
      }),
    );

    if (!this.destroyed && loadVersion === this.mapLoadVersion && this.activeTileMapId === mapId) {
      const keepLimit = useRuntimeStore.getState().isMobileMode ? 1 : 2;
      await assetLoader.registerMapTextures(
        mapId,
        [...this.loadedTilePaths, ...this.activeBgPaths],
        keepLimit,
      );
    }
  }

  async loadMap(mapId: number): Promise<void> {
    const loadVersion = ++this.mapLoadVersion;
    const hadPrevMap = this.currentMapData !== null;
    this.alertUntilMs = 0;
    this.ladderVisualOffsetX = 0;
    this.wildRespawnTimerMs = 0;
    this.isWarping = false;
    this.autoDemoPauseMs = 0;
    this.attackTimeline.cancel();
    this.playerDoll?.cancelAttack();

    const runtime = useRuntimeStore.getState();
    const isMobile = runtime.isMobileMode;
    runtime.setSitting(false);
    runtime.setAutoAttackDemo(false);
    runtime.setLoadingLabel('正在加载地图场景…');
    const manifest = runtime.manifest;
    const mapEntry = manifest?.maps.find((m) => m.id === mapId);
    const shouldUseTiles = Boolean(mapEntry?.tilesPath) && (isMobile || this.maxTextureSize < 8192);

    // Fetch next map metadata (and either tiled JSON or monolithic map.png) while fading out
    const [loadedMono, loadedDataOnly, loadedTiles] = await Promise.all([
      manifest && !shouldUseTiles ? assetLoader.loadMapData(mapId) : Promise.resolve(null),
      manifest && shouldUseTiles ? assetLoader.loadMapDataOnly(mapId) : Promise.resolve(null),
      manifest && shouldUseTiles ? assetLoader.loadMapTilesMeta(mapId) : Promise.resolve(null),
      hadPrevMap ? this.fadeTo(1, 170) : Promise.resolve(),
    ]);
    if (this.destroyed || loadVersion !== this.mapLoadVersion) return;

    this.parallaxBack.clear();
    this.activeTilesMeta = null;
    this.activeTileMapId = mapId;
    this.tileSprites.clear();
    this.tileLoading.clear();
    this.loadedTilePaths.clear();
    this.activeBgPaths = [];

    for (const child of this.mapBgLayer.removeChildren()) {
      child.destroy({ children: true, texture: false, textureSource: false });
    }
    this.clearPortalLayer();
    this.clearNpcLayer();
    for (const child of this.debugLayer.removeChildren()) {
      child.destroy({ children: true, texture: false, textureSource: false });
    }
    this.mobs.clear();
    this.skills.clear();
    this.bots.clear();

    let mapData: MapData;
    let imgWidth = 1800;
    let imgHeight = 820;

    if (shouldUseTiles && loadedDataOnly && loadedTiles && loadedTiles.width > 0 && loadedTiles.height > 0) {
      mapData = loadedDataOnly;
      imgWidth = loadedTiles.width;
      imgHeight = loadedTiles.height;
      this.activeTilesMeta = loadedTiles;
    } else if (loadedMono?.data) {
      mapData = loadedMono.data;
      if (loadedMono.texture) {
        const bg = new Sprite(loadedMono.texture);
        imgWidth = loadedMono.texture.width;
        imgHeight = loadedMono.texture.height;
        this.mapBgLayer.addChild(bg);
      }
    } else {
      mapData = createFallbackMapData(mapId);
      this.renderFallbackBackdrop(mapData, imgWidth, imgHeight);
    }

    this.currentMapData = mapData;
    this.world = new FootholdWorld(mapData, imgWidth, imgHeight);

    // Spawn player at map spawn point
    const spawn = this.world.findSpawnPoint(mapData);
    this.playerBody = {
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      facing: -1,
      onGround: spawn.footholdId !== null,
      footholdId: spawn.footholdId,
      onLadder: null,
      dropThroughUntil: 0,
      ladderCooldownUntil: 0,
      airJumpsUsed: 0,
      airborneMs: 0,
      jumpedAirborne: false,
    };
    this.prevPlayerPos = { x: spawn.x, y: spawn.y };
    this.fixedLoop.clearPendingEdges();
    this.lastPosSyncMs = this.fixedLoop.simTimeMs;

    useRuntimeStore.getState().setCurrentMapBounds({
      mapId,
      originX: this.world.bounds.originX,
      originY: this.world.bounds.originY,
      imgWidth: this.world.bounds.imgWidth,
      imgHeight: this.world.bounds.imgHeight,
    });
    this.syncPlayerWorldPos(spawn.x, spawn.y, true);

    // Load authentic parallax background & foreground overlay layers
    if (mapData.backgrounds?.length) {
      await this.parallaxBack.load(mapData.backgrounds);
      if (this.destroyed || loadVersion !== this.mapLoadVersion) return;
    }

    // Snap camera immediately to player before loading visible tiles
    const px = this.world.worldToPixel(spawn.x, spawn.y);
    this.camX = px.x;
    this.camY = px.y;
    this.syncCameraAndBackground(0);

    this.activeBgPaths = (mapData.backgrounds ?? []).map((b) => b.file).filter(Boolean);
    if (this.activeTilesMeta) {
      await this.updateVisibleMapTiles(loadVersion);
      if (this.destroyed || loadVersion !== this.mapLoadVersion) return;
    } else {
      // Register active map textures and evict stale map textures (> 2 retained maps on desktop, > 1 on mobile)
      const mapTexPaths = [mapEntry?.imagePath, ...this.activeBgPaths].filter((p): p is string => Boolean(p));
      await assetLoader.registerMapTextures(mapId, mapTexPaths, isMobile ? 1 : 2);
      if (this.destroyed || loadVersion !== this.mapLoadVersion) return;
    }

    useRuntimeStore.getState().setLoadingLabel(null);

    // Render debug footholds / ladders / portals
    this.buildDebugOverlay();
    this.buildTownPortals();
    void this.buildTownNpcs(mapData, loadVersion, spawn);

    // Snap pet to player & spawn bots (town) or wild field mobs (hunting grounds)
    this.pet.snapToPlayer(this.world, spawn.x, spawn.y, this.playerBody.facing);
    if (this.isWildMap(mapId)) {
      void this.mobs.spawnWildField(this.world, manifest, mapId, isMobile ? 6 : 10);
    } else {
      this.bots.spawnForMap(this.world, manifest, isMobile ? 2 : 5);
    }

    // Play town BGM (unless Cash Shop modal is currently open)
    if (mapEntry?.bgmPath && useRuntimeStore.getState().activeModal !== 'cashshop') {
      void audioManager.playBgm(mapEntry.bgmPath);
    }

    if (hadPrevMap) {
      await this.fadeTo(0, 220);
    }
  }

  private async warpWithinMap(destX: number, destY: number): Promise<void> {
    if (this.isWarping || !this.world) return;
    const startVersion = this.mapLoadVersion;
    this.isWarping = true;
    await this.fadeTo(1, 110);
    if (this.destroyed || startVersion !== this.mapLoadVersion || !this.world) {
      this.isWarping = false;
      return;
    }
    const landing = this.world.findFootholdBelow(destX, destY - 24);
    this.playerBody.x = destX;
    this.playerBody.y = landing ? landing.y : destY;
    this.playerBody.vx = 0;
    this.playerBody.vy = 0;
    this.playerBody.onGround = landing !== null;
    this.playerBody.footholdId = landing ? landing.fh.id : null;
    this.playerBody.onLadder = null;
    this.playerBody.airJumpsUsed = 0;
    this.playerBody.airborneMs = 0;
    this.playerBody.jumpedAirborne = false;
    this.ladderVisualOffsetX = 0;
    this.prevPlayerPos = { x: this.playerBody.x, y: this.playerBody.y };
    this.fixedLoop.clearPendingEdges();
    this.pet.snapToPlayer(this.world, this.playerBody.x, this.playerBody.y, this.playerBody.facing);
    const destPx = this.world.worldToPixel(this.playerBody.x, this.playerBody.y);
    this.camX = destPx.x;
    this.camY = destPx.y;
    this.syncCameraAndBackground(0);
    this.syncPlayerWorldPos(this.playerBody.x, this.playerBody.y, true);
    await this.fadeTo(0, 180);
    this.isWarping = false;
  }

  private renderFallbackBackdrop(mapData: MapData, w: number, h: number): void {
    const sky = new Graphics();
    const palettes: Record<number, [number, number]> = {
      100000000: [0x6ec3f4, 0x73c963],
      101000000: [0x2a5f5d, 0x3b8c6e],
      104000000: [0x4da8eb, 0x3f8bd4],
      200000000: [0x82b7ff, 0xdbeafe],
      220000000: [0x6d7ef7, 0xf9a8d4],
    };
    const [topColor, groundColor] = palettes[mapData.id] ?? [0x6ec3f4, 0x73c963];
    sky.rect(0, 0, w, h).fill(topColor);
    // Decorative stylized platforms so the fallback map feels playable immediately
    const fhs = Array.isArray(mapData.footholds)
      ? mapData.footholds
      : Object.values(mapData.footholds);
    const ox = mapData.bounds?.originX ?? 900;
    const oy = mapData.bounds?.originY ?? 560;
    for (const fh of fhs) {
      sky
        .poly([
          fh.x1 + ox,
          fh.y1 + oy,
          fh.x2 + ox,
          fh.y2 + oy,
          fh.x2 + ox,
          fh.y2 + oy + 26,
          fh.x1 + ox,
          fh.y1 + oy + 26,
        ])
        .fill(groundColor)
        .stroke({ color: 0x264b2a, width: 2 });
    }
    for (const lr of mapData.ladderRopes ?? []) {
      sky
        .moveTo(lr.x + ox, lr.y1 + oy)
        .lineTo(lr.x + ox, lr.y2 + oy)
        .stroke({ color: lr.isLadder ? 0xd97706 : 0xfde68a, width: 5 });
    }
    const banner = new Text({
      text: `${mapData.zhName || mapData.name}（离线素材待合入 · 骨架沙盒模式）`,
      style: new TextStyle({
        fontSize: 22,
        fontWeight: '700',
        fill: '#ffffff',
        stroke: { color: '#1e293b', width: 4 },
      }),
    });
    banner.anchor.set(0.5);
    banner.x = w / 2;
    banner.y = 110;
    this.mapBgLayer.addChild(sky, banner);
  }

  private buildDebugOverlay(): void {
    if (!this.world) return;
    const g = new Graphics();
    for (const fh of this.world.walkable) {
      const p1 = this.world.worldToPixel(fh.x1, fh.y1);
      const p2 = this.world.worldToPixel(fh.x2, fh.y2);
      g.moveTo(p1.x, p1.y).lineTo(p2.x, p2.y).stroke({ color: 0x22c55e, width: 2 });
    }
    for (const lr of this.world.ladders) {
      const p1 = this.world.worldToPixel(lr.x, lr.y1);
      const p2 = this.world.worldToPixel(lr.x, lr.y2);
      g.moveTo(p1.x, p1.y).lineTo(p2.x, p2.y).stroke({ color: 0xfacc15, width: 3 });
    }
    this.debugLayer.addChild(g);
  }

  private async prewarmPortalFrames(): Promise<void> {
    if (this.portalFrames.length > 0) return;
    const atlas = assetLoader.getPortalAnim();
    if (!atlas?.frames?.length) return;
    const textures = await Promise.all(atlas.frames.map((f) => assetLoader.loadTexture(f.file)));
    if (this.destroyed) return;
    const out: { tex: Texture; origin: { x: number; y: number }; delay: number }[] = [];
    atlas.frames.forEach((f, idx) => {
      const tex = textures[idx];
      if (tex && !tex.destroyed) {
        out.push({
          tex,
          origin: f.origin ?? { x: Math.round(tex.width / 2), y: tex.height },
          delay: f.delay ?? 100,
        });
      }
    });
    this.portalFrames = out;
  }

  private clearPortalLayer(): void {
    this.activePortals = [];
    for (const child of this.portalLayer.removeChildren()) {
      child.destroy({ children: true, texture: false, textureSource: false });
    }
  }

  private buildTownPortals(): void {
    this.clearPortalLayer();
    if (!this.world || !this.currentMapData) return;
    const manifest = useRuntimeStore.getState().manifest;
    const mapById = new Map((manifest?.maps ?? []).map((m) => [m.id, m]));
    const portals = this.currentMapData.portals ?? [];

    for (const portal of portals) {
      if (portal.portalName === 'sp' || !mapById.has(portal.toMap)) continue;
      if (
        portal.toMap === this.currentMapData.id &&
        !portals.some((p) => p.portalName === portal.toName)
      ) {
        continue;
      }
      const px = this.world.worldToPixel(portal.x, portal.y);
      let animSprite: Sprite | null = null;

      if (this.portalFrames.length > 0) {
        const f0 = this.portalFrames[this.portalFrameIdx % this.portalFrames.length];
        const sp = new Sprite(f0.tex);
        sp.x = Math.round(px.x - f0.origin.x);
        sp.y = Math.round(px.y - f0.origin.y);
        this.portalLayer.addChild(sp);
        animSprite = sp;
      } else {
        const glow = new Graphics();
        glow.ellipse(0, -28, 22, 34).fill({ color: 0x38bdf8, alpha: 0.35 });
        glow.ellipse(0, -24, 13, 22).fill({ color: 0xe0f2fe, alpha: 0.65 });
        glow.x = px.x;
        glow.y = px.y;
        this.portalLayer.addChild(glow);
      }

      // Destination capsule hint revealed smoothly when player stands near portal
      const destMeta = mapById.get(portal.toMap);
      const hintText =
        portal.toMap === this.currentMapData.id
          ? '↑ 传送'
          : `↑ ${destMeta?.zhName || destMeta?.name || '前往下一张地图'}`;
      const hint = new Container();
      const label = new Text({
        text: hintText,
        style: new TextStyle({
          fontFamily: 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
          fontSize: 11,
          fontWeight: '700',
          fill: '#fef08a',
        }),
      });
      label.anchor.set(0.5, 0.5);
      const pw = label.width + 14;
      const ph = label.height + 6;
      const bg = new Graphics();
      bg.roundRect(-pw / 2, -ph / 2, pw, ph, 6)
        .fill({ color: 0x0f172a, alpha: 0.85 })
        .stroke({ color: 0xfacc15, width: 1.2, alpha: 0.9 });
      hint.addChild(bg, label);
      hint.x = Math.round(px.x);
      hint.y = Math.round(px.y - 108);
      hint.alpha = 0;
      this.portalLayer.addChild(hint);

      this.activePortals.push({
        wx: portal.x,
        wy: portal.y,
        sprite: animSprite,
        hint,
      });
    }
  }

  private isWildMap(mapId: number): boolean {
    const entry = useRuntimeStore.getState().manifest?.maps.find((m) => m.id === mapId);
    return Boolean(entry?.isWild) || mapId === 104040000 || mapId === 104010001;
  }

  private showNpcBubble(holder: Container, text: string): void {
    for (let i = this.activeNpcBubbles.length - 1; i >= 0; i--) {
      if (this.activeNpcBubbles[i].node.parent === holder) {
        const old = this.activeNpcBubbles[i].node;
        old.parent?.removeChild(old);
        old.destroy({ children: true, texture: false, textureSource: false });
        this.activeNpcBubbles.splice(i, 1);
      }
    }
    const bubble = buildPixelChatBalloon(text, 176);
    bubble.y = -76;
    holder.addChild(bubble);
    this.activeNpcBubbles.push({ node: bubble, remainingMs: 4200 });
  }

  private async buildTownNpcs(
    mapData: MapData,
    loadVersion: number,
    spawnPos?: { x: number; y: number },
  ): Promise<void> {
    if (!this.world || this.destroyed || loadVersion !== this.mapLoadVersion) return;
    const manifest = useRuntimeStore.getState().manifest;
    if (!manifest?.npcs?.length) return;
    const availableNpcIds = new Set(manifest.npcs.map((n) => n.id));
    const seen = new Set<number>();
    let placements = (mapData.npcs ?? []).filter((p) => {
      if (p.hidden || !availableNpcIds.has(p.id) || seen.has(p.id)) return false;
      seen.add(p.id);
      return true;
    });
    if (useRuntimeStore.getState().isMobileMode && spawnPos && placements.length > 0) {
      placements = placements
        .map((p) => ({
          p,
          dist: Math.hypot(p.x - spawnPos.x, p.y - spawnPos.y),
        }))
        .filter((entry) => entry.dist <= 680)
        .sort((a, b) => a.dist - b.dist)
        .slice(0, 6)
        .map((entry) => entry.p);
    }
    if (placements.length === 0) return;

    const concurrency = Math.min(5, placements.length);
    let cursor = 0;

    const worker = async () => {
      while (cursor < placements.length) {
        if (this.destroyed || loadVersion !== this.mapLoadVersion || !this.world) return;
        const placement = placements[cursor++];
        const meta = await assetLoader.loadNpcMeta(placement.id);
        if (this.destroyed || loadVersion !== this.mapLoadVersion || !this.world) return;
        if (!meta?.data.stand) continue;
        const gifSource = await assetLoader.loadGif(
          resolveRelativeToJson(meta.basePath, meta.data.stand),
        );
        if (this.destroyed || loadVersion !== this.mapLoadVersion || !this.world) return;
        if (!gifSource) continue;

        const holder = new Container();
        const gif = new GifSprite({ source: gifSource, autoPlay: true, loop: true });
        gif.anchor.set(0.5, 1);
        if (placement.flip) gif.scale.x = -1;

        const npcName = meta.data.zhName || meta.data.name || placement.name || '';
        const label = new Text({
          text: npcName,
          style: new TextStyle({
            fontSize: 11,
            fontWeight: '700',
            fill: '#fef08a',
            stroke: { color: '#111827', width: 3 },
          }),
        });
        label.anchor.set(0.5, 0);
        label.y = 4;

        holder.addChild(gif, label);
        holder.eventMode = 'static';
        holder.cursor = 'pointer';
        holder.on('pointerover', () => {
          gif.tint = 0xfff7cc;
          label.scale.set(1.06);
        });
        holder.on('pointerout', () => {
          gif.tint = 0xffffff;
          label.scale.set(1);
        });
        holder.on('pointertap', () => {
          const runtime = useRuntimeStore.getState();
          if (runtime.activeModal !== 'none') return;
          audioManager.playSfx('bt_click');
          const lower = npcName.toLowerCase();
          if (lower.includes('gacha')) {
            this.showNpcBubble(holder, '来试试手气吧！本期百宝箱塞满绝版椅子~');
            if (runtime.isMobileMode) {
              runtime.setWardrobeSection('gacha');
              runtime.setMobileDrawer('wardrobe');
            } else {
              runtime.setActiveModal('gacha');
            }
          } else if (lower.includes('cody') || lower.includes('nana')) {
            this.showNpcBubble(holder, '想换个经典 079 发型还是染色？交给我吧！');
            if (runtime.isMobileMode) {
              runtime.setWardrobeSection('salon');
              runtime.setMobileDrawer('wardrobe');
            } else {
              runtime.setActiveModal('salon');
            }
          } else if (lower.includes('spinel') || lower.includes('cassandra') || lower.includes('gaga')) {
            this.showNpcBubble(holder, '免费试衣间全场点装随便挑，随时保存穿搭！');
            if (runtime.isMobileMode) {
              runtime.setWardrobeSection('outfit');
              runtime.setMobileDrawer('wardrobe');
            } else {
              runtime.setActiveModal('cashshop');
            }
          } else {
            this.showNpcBubble(holder, '欢迎回到 079 冒险岛！听歌逛街或去训练场刷怪都可以哦~');
            runtime.pushMegaphone(`[${npcName}] 欢迎回到 079 冒险岛！逛街听歌累了就坐下休息吧~`, 'blue');
          }
        });

        const px = this.world.worldToPixel(placement.x, placement.y);
        holder.x = Math.round(px.x);
        holder.y = Math.round(px.y);
        this.npcLayer.addChild(holder);
      }
    };

    await Promise.all(Array.from({ length: concurrency }, () => worker()));
  }

  private handleAttackTimelineEvents(events: AttackTimelineEvent[]): void {
    if (this.destroyed || !this.world || !this.playerDoll) return;
    for (const ev of events) {
      if (ev.type === 'attackStart') {
        this.playerDoll.setExternalAttackFrame(ev.pose, ev.frameIdx);
      } else if (ev.type === 'strike') {
        this.playerDoll.triggerAfterimage(ev.pose, ev.speedScale);
        if (ev.isSkill) {
          const skillSfx = `skill_${ev.job}`;
          if (audioManager.hasSfx(skillSfx)) {
            audioManager.playSfx(skillSfx);
          }
          const p = this.world.worldToPixel(this.playerBody.x, this.playerBody.y);
          this.skills.spawnJobSkill(ev.job, p.x, p.y, this.playerBody.facing);
          const isAoe = ev.job === 'magician' || ev.job === 'warrior';
          this.mobs.damageArea(
            this.world,
            isAoe ? this.playerBody.x : this.playerBody.x + this.playerBody.facing * 140,
            this.playerBody.y - 24,
            isAoe ? 240 : 170,
            isAoe ? 140 : 80,
            920,
            ev.job === 'thief' || ev.job === 'bowman' ? 3 : 2,
            `${ev.job}_hit`,
          );
        } else if (ev.isProne) {
          const swingSfx = audioManager.hasSfx(ev.profile.sfxKey)
            ? ev.profile.sfxKey
            : ev.profile.archetype === 'crossbow'
              ? 'weapon_bow'
              : 'weapon_swordS';
          audioManager.playSfx(swingSfx);
          this.mobs.damageArea(
            this.world,
            this.playerBody.x + this.playerBody.facing * 48,
            this.playerBody.y - 12,
            48,
            22,
            420,
            1,
          );
        } else {
          const swingSfx = audioManager.hasSfx(ev.profile.sfxKey)
            ? ev.profile.sfxKey
            : ev.profile.archetype === 'crossbow'
              ? 'weapon_bow'
              : 'weapon_swordL';
          audioManager.playSfx(swingSfx);
          if (ev.profile.projectile) {
            const p = this.world.worldToPixel(this.playerBody.x, this.playerBody.y);
            this.skills.spawnBasicProjectile(ev.profile.projectile, p.x, p.y, this.playerBody.facing);
          }
          const hb = ev.profile.hitbox;
          this.mobs.damageArea(
            this.world,
            this.playerBody.x + this.playerBody.facing * hb.offsetX,
            this.playerBody.y + hb.offsetY,
            hb.halfW,
            hb.halfH,
            480,
            1,
          );
        }
      } else if (ev.type === 'attackEnd') {
        this.playerDoll.setExternalAttackFrame(null, 0);
      }
    }
  }

  private tryToggleSitting(): void {
    const runtime = useRuntimeStore.getState();
    if (runtime.isSitting) {
      runtime.setSitting(false);
      return;
    }
    if (!this.playerBody.onGround || this.playerBody.onLadder) {
      return;
    }
    runtime.setSitting(true);
    this.playerBody.vx = 0;
    this.bots.reactToPlayer('sit', this.playerBody.x, this.playerBody.y);
  }

  private onTick = (ticker: { deltaMS: number }): void => {
    if (this.destroyed || !this.world || !this.playerDoll) return;
    const deltaMs = Math.min(50, ticker.deltaMS);
    const dt = deltaMs / 1000;
    const state = useGameStore.getState();
    const runtime = useRuntimeStore.getState();
    const snap = this.input.consumeSnapshot();
    this.syncWeaponSummary();

    // Update fade overlay per render frame
    this.stepFade(deltaMs);

    if (runtime.activeModal !== 'none' || runtime.mobileDrawer === 'more') {
      this.fixedLoop.clearPendingEdges();
    } else {
      this.fixedLoop.pushEdges({
        jumpJustPressed: snap.jumpJustPressed,
        attackJustPressed: snap.attackJustPressed,
        skillJustPressed: snap.skillJustPressed,
        teleportJustPressed: snap.teleportJustPressed,
        portalJustPressed: snap.portalJustPressed,
        sitJustPressed: snap.sitJustPressed,
        expressionJustPressed: snap.expressionJustPressed,
      });
    }

    let portalTriggered = false;
    const { alpha, simTimeMs } = this.fixedLoop.advance(deltaMs, (fixedDt, fixedMs, nowSimMs, edges) => {
      if (!this.world || !this.playerDoll) return false;
      this.prevPlayerPos.x = this.playerBody.x;
      this.prevPlayerPos.y = this.playerBody.y;

      if (this.skillCooldownMs > 0) this.skillCooldownMs = Math.max(0, this.skillCooldownMs - fixedMs);
      if (this.teleportCooldownMs > 0) {
        this.teleportCooldownMs = Math.max(0, this.teleportCooldownMs - fixedMs);
      }
      if (this.portalCooldownMs > 0) {
        this.portalCooldownMs = Math.max(0, this.portalCooldownMs - fixedMs);
      }

      // Expressions (F1~F7 or 1~7)
      if (edges.expressionJustPressed) {
        runtime.triggerExpression(edges.expressionJustPressed, 3500);
      }

      // Toggle sitting on chair (C)
      if (edges.sitJustPressed) {
        this.tryToggleSitting();
      }

      // Stand up automatically if player moves, jumps, attacks, casts skills, or teleports while sitting
      let isSitting = useRuntimeStore.getState().isSitting;
      if (
        isSitting &&
        (snap.left ||
          snap.right ||
          edges.jumpJustPressed ||
          edges.attackJustPressed ||
          edges.skillJustPressed ||
          (state.job === 'magician' && edges.teleportJustPressed))
      ) {
        runtime.setSitting(false);
        isSitting = false;
      }

      // Magician Teleport (Q)
      if (
        !isSitting &&
        state.job === 'magician' &&
        edges.teleportJustPressed &&
        this.teleportCooldownMs <= 0
      ) {
        this.teleportCooldownMs = 360;
        const oldPx = this.world.worldToPixel(this.playerBody.x, this.playerBody.y);
        this.skills.spawnTeleport(oldPx.x, oldPx.y);

        const wasOnLadder = this.playerBody.onLadder !== null;
        const dirX = snap.left ? -1 : snap.right ? 1 : this.playerBody.facing;
        const dirY = snap.up ? -1 : snap.down ? 1 : 0;
        if (snap.left && !snap.right) this.playerBody.facing = -1;
        else if (snap.right && !snap.left) this.playerBody.facing = 1;

        const teleportDist = runtime.isMobileMode ? 72 : 150;
        const targetX = Math.max(
          this.world.bounds.minX + 30,
          Math.min(this.world.bounds.maxX - 30, this.playerBody.x + (dirY === 0 ? dirX * teleportDist : 0)),
        );

        if (dirY === -1) {
          // Upward teleport: snap to nearest reachable upper platform if one exists
          const upper = this.world.findFootholdAbove(targetX, this.playerBody.y, 230);
          if (upper) {
            this.playerBody.x = targetX;
            this.playerBody.y = upper.y;
            this.playerBody.footholdId = upper.fh.id;
            this.playerBody.onGround = true;
            this.playerBody.vx = 0;
            this.playerBody.vy = 0;
            this.playerBody.onLadder = null;
            this.playerBody.airJumpsUsed = 0;
            this.playerBody.ladderCooldownUntil = nowSimMs + 220;
          } else if (wasOnLadder) {
            // Detach cleanly from ladder even when no upper platform exists
            this.playerBody.onLadder = null;
            this.playerBody.onGround = false;
            this.playerBody.footholdId = null;
            this.playerBody.vy = 0;
            this.playerBody.ladderCooldownUntil = nowSimMs + 220;
          }
        } else if (dirY === 1) {
          // Downward teleport: snap to nearest reachable lower platform below
          const lower = this.world.findFootholdBelow(
            targetX,
            this.playerBody.y + 12,
            this.playerBody.footholdId,
          );
          if (lower && lower.y <= this.playerBody.y + 280) {
            this.playerBody.x = targetX;
            this.playerBody.y = lower.y;
            this.playerBody.footholdId = lower.fh.id;
            this.playerBody.onGround = true;
            this.playerBody.vx = 0;
            this.playerBody.vy = 0;
            this.playerBody.onLadder = null;
            this.playerBody.airJumpsUsed = 0;
            this.playerBody.ladderCooldownUntil = nowSimMs + 220;
          } else if (wasOnLadder) {
            this.playerBody.onLadder = null;
            this.playerBody.onGround = false;
            this.playerBody.footholdId = null;
            this.playerBody.vy = 0;
            this.playerBody.ladderCooldownUntil = nowSimMs + 220;
          }
        } else {
          // Horizontal teleport: land on nearby elevation platform, or enter free-fall over cliffs
          const land = this.world.findFootholdBelow(targetX, this.playerBody.y - 60);
          if (land && land.y <= this.playerBody.y + 110) {
            this.playerBody.x = targetX;
            this.playerBody.y = land.y;
            this.playerBody.footholdId = land.fh.id;
            this.playerBody.onGround = true;
            this.playerBody.vx = 0;
            this.playerBody.vy = 0;
            this.playerBody.onLadder = null;
            this.playerBody.airJumpsUsed = 0;
            this.playerBody.ladderCooldownUntil = nowSimMs + 220;
          } else {
            this.playerBody.x = targetX;
            this.playerBody.onGround = false;
            this.playerBody.footholdId = null;
            this.playerBody.onLadder = null;
            this.playerBody.vx = 0;
            this.playerBody.vy = 0;
            this.playerBody.ladderCooldownUntil = nowSimMs + 220;
          }
        }

        // Prevent render interpolation smear after instant teleport
        this.prevPlayerPos.x = this.playerBody.x;
        this.prevPlayerPos.y = this.playerBody.y;

        const newPx = this.world.worldToPixel(this.playerBody.x, this.playerBody.y);
        this.skills.spawnTeleport(newPx.x, newPx.y);
        audioManager.playSfx(audioManager.hasSfx('skill_teleport') ? 'skill_teleport' : 'jump');
      }

      // Step player physics (lock ground horizontal/jump inputs while ground attack animates)
      if (!isSitting && !this.isWarping) {
        const prevWorldX = this.playerBody.x;
        const groundAttackLocked = this.playerBody.onGround && this.attackTimeline.isPlaying();
        const stepRes = this.world.stepBody(
          this.playerBody,
          groundAttackLocked
            ? {
                left: false,
                right: false,
                up: false,
                down: false,
                jumpJustPressed: false,
                canDoubleJump: false,
              }
            : {
                left: snap.left,
                right: snap.right,
                up: snap.up,
                down: snap.down,
                jumpJustPressed: edges.jumpJustPressed,
                canDoubleJump: state.job === 'thief',
              },
          fixedDt,
          nowSimMs,
        );

        if (stepRes.ladderAttached) {
          this.ladderVisualOffsetX = prevWorldX - this.playerBody.x;
        } else if (this.ladderVisualOffsetX !== 0) {
          this.ladderVisualOffsetX *= Math.exp(-22 * fixedDt);
          if (Math.abs(this.ladderVisualOffsetX) < 0.5) {
            this.ladderVisualOffsetX = 0;
          }
        }

        if (stepRes.jumped) {
          audioManager.playSfx('jump');
        }
        if (stepRes.doubleJumped) {
          audioManager.playSfx(audioManager.hasSfx('skill_flash_jump') ? 'skill_flash_jump' : 'jump');
          const p = this.world.worldToPixel(this.playerBody.x, this.playerBody.y);
          this.skills.spawnFlashJump(p.x, p.y, this.playerBody.facing);
        }
      }

      // Basic Attack (Ctrl / X) & Signature Job Skill (W / Shift) driven by pure TS AttackTimeline
      if (isSitting || this.playerBody.onLadder) {
        if (this.attackTimeline.isPlaying()) {
          this.attackTimeline.cancel();
          this.playerDoll.setExternalAttackFrame(null, 0);
        }
      } else if (!this.isWarping) {
        const weaponProfile = this.playerDoll.getWeaponProfile();
        if (
          !this.combatProjectilesWarmed &&
          (edges.attackJustPressed || edges.skillJustPressed || runtime.autoAttackDemo)
        ) {
          this.skills.prewarmCombatProjectiles();
          this.combatProjectilesWarmed = true;
        }
        if (edges.attackJustPressed && !this.attackTimeline.isPlaying()) {
          const isProne =
            this.playerBody.onGround &&
            snap.down &&
            !snap.up &&
            this.playerDoll.hasPose('proneStab');
          if (!isProne) {
            if (snap.left && !snap.right) this.playerBody.facing = -1;
            else if (snap.right && !snap.left) this.playerBody.facing = 1;
          }
          this.alertUntilMs = nowSimMs + 3500;
          const startEvents = this.attackTimeline.startAttack({
            profile: weaponProfile,
            job: state.job,
            pose: isProne ? 'proneStab' : undefined,
            isProne,
            resolveFrameDelays: (pose) => this.playerDoll!.getBodyFrameDelays(pose),
          });
          this.handleAttackTimelineEvents(startEvents);
        } else if (
          runtime.autoAttackDemo &&
          !this.attackTimeline.isPlaying() &&
          runtime.activeModal === 'none'
        ) {
          this.autoDemoPauseMs -= fixedMs;
          if (this.autoDemoPauseMs <= 0) {
            this.autoDemoPauseMs = 260;
            this.alertUntilMs = nowSimMs + 3500;
            const startEvents = this.attackTimeline.startAttack({
              profile: weaponProfile,
              job: state.job,
              resolveFrameDelays: (pose) => this.playerDoll!.getBodyFrameDelays(pose),
            });
            this.handleAttackTimelineEvents(startEvents);
          }
        }

        if (edges.skillJustPressed && this.skillCooldownMs <= 0) {
          if (snap.left && !snap.right) this.playerBody.facing = -1;
          else if (snap.right && !snap.left) this.playerBody.facing = 1;
          this.skillCooldownMs = 560;
          this.alertUntilMs = nowSimMs + 3500;
          const startEvents = this.attackTimeline.startAttack({
            profile: weaponProfile,
            job: state.job,
            speedMultiplier: 0.85,
            isSkill: true,
            force: true,
            resolveFrameDelays: (pose) => this.playerDoll!.getBodyFrameDelays(pose),
          });
          this.handleAttackTimelineEvents(startEvents);
        }
      }

      if (this.attackTimeline.isPlaying()) {
        const stepEvents = this.attackTimeline.step(fixedMs);
        this.handleAttackTimelineEvents(stepEvents);
        if (this.attackTimeline.isPlaying()) {
          this.playerDoll.setExternalAttackFrame(
            this.attackTimeline.getActivePose(),
            this.attackTimeline.getFrameIdx(),
          );
        }
      }

      // Pickup drops with Z
      if (snap.pickupHeld) {
        this.mobs.tryPickup(this.playerBody.x, this.playerBody.y);
      }

      // Portal warp check (Up key near a linked town portal)
      if (
        !isSitting &&
        !this.isWarping &&
        !this.playerBody.onLadder &&
        edges.portalJustPressed &&
        this.portalCooldownMs <= 0 &&
        this.currentMapData
      ) {
        const latestManifest = useRuntimeStore.getState().manifest;
        const validIds = new Set((latestManifest?.maps ?? []).map((m) => m.id));
        const portals = this.currentMapData.portals ?? [];
        for (const portal of portals) {
          if (portal.portalName === 'sp' || !validIds.has(portal.toMap)) continue;
          if (Math.hypot(portal.x - this.playerBody.x, portal.y - this.playerBody.y) < 52) {
            if (portal.toMap === this.currentMapData.id) {
              const dest = portals.find((p) => p.portalName === portal.toName);
              if (!dest) continue;
              this.portalCooldownMs = 800;
              audioManager.playSfx('portal');
              void this.warpWithinMap(dest.x, dest.y);
              portalTriggered = true;
              return false;
            }
            this.portalCooldownMs = 800;
            audioManager.playSfx('portal');
            state.setCurrentMapId(portal.toMap);
            portalTriggered = true;
            return false;
          }
        }
      }

      // Step autonomous world entities in fixed 60Hz substeps
      this.bots.update(this.world, fixedMs, nowSimMs);
      this.mobs.update(this.world, this.playerBody.x, this.playerBody.y, fixedMs, nowSimMs);
      this.pet.update(this.world, this.playerBody, fixedMs, (wx, wy) => this.mobs.tryPickup(wx, wy));

      if (this.currentMapData && this.isWildMap(this.currentMapData.id)) {
        this.wildRespawnTimerMs += fixedMs;
        if (this.wildRespawnTimerMs >= 10000) {
          this.wildRespawnTimerMs = 0;
          const rt = useRuntimeStore.getState();
          if (rt.activeMobCount < 6) {
            void this.mobs.spawnWildField(this.world, rt.manifest, this.currentMapData.id, 10);
          }
        }
      }

      return true;
    });

    if (portalTriggered) return;

    const latestRuntime = useRuntimeStore.getState();
    const isSitting = latestRuntime.isSitting;
    const activeExpr =
      latestRuntime.expression !== 'default' && Date.now() < latestRuntime.expressionUntil
        ? latestRuntime.expression
        : 'default';
    this.playerDoll.setExpression(activeExpr);

    // Update Player Paper-Doll Pose & Render-Interpolated Position
    this.playerDoll.setFacing(this.playerBody.facing);
    if (isSitting) {
      this.alertUntilMs = 0;
      this.attackTimeline.cancel();
      this.playerDoll.cancelAttack();
      this.playerDoll.setPose('sit');
    } else if (this.playerBody.onLadder) {
      this.alertUntilMs = 0;
      this.attackTimeline.cancel();
      this.playerDoll.cancelAttack();
      this.playerDoll.setPose(this.playerBody.onLadder.isLadder ? 'ladder' : 'rope');
    } else if (!this.attackTimeline.isPlaying()) {
      const showJumpPose =
        !this.playerBody.onGround &&
        (this.playerBody.jumpedAirborne ||
          (this.playerBody.airborneMs ?? 0) > 85 ||
          this.playerBody.vy > 140);
      if (showJumpPose) {
        this.playerDoll.setPose('jump');
      } else if (this.playerBody.onGround && snap.down && !snap.up) {
        this.playerDoll.setPose('prone');
      } else if (Math.abs(this.playerBody.vx) > 8) {
        this.playerDoll.setPose(this.playerDoll.getWalkPose());
      } else if (simTimeMs < this.alertUntilMs) {
        this.playerDoll.setPose('alert');
      } else {
        this.playerDoll.setPose(this.playerDoll.getStandPose());
      }
    }

    const renderX = this.prevPlayerPos.x + (this.playerBody.x - this.prevPlayerPos.x) * alpha;
    const renderY = this.prevPlayerPos.y + (this.playerBody.y - this.prevPlayerPos.y) * alpha;
    const playerPx = this.world.worldToPixel(renderX, renderY);
    this.playerDoll.root.x = Math.round(
      playerPx.x + (this.playerBody.onLadder ? this.ladderVisualOffsetX : 0),
    );
    this.playerDoll.root.y = Math.round(playerPx.y);
    this.playerDoll.update(deltaMs, !this.playerBody.onLadder || snap.up !== snap.down);

    // Animate portals & fade proximity destination hints
    if (this.activePortals.length > 0) {
      let frameChanged = false;
      if (this.portalFrames.length > 1) {
        this.portalElapsedMs += deltaMs;
        const curDelay = this.portalFrames[this.portalFrameIdx % this.portalFrames.length].delay;
        if (this.portalElapsedMs >= curDelay) {
          this.portalElapsedMs -= curDelay;
          this.portalFrameIdx = (this.portalFrameIdx + 1) % this.portalFrames.length;
          frameChanged = true;
        }
      }
      const curFrame = this.portalFrames[this.portalFrameIdx % Math.max(1, this.portalFrames.length)];
      const hintBlend = 1 - Math.exp(-10 * dt);
      for (const p of this.activePortals) {
        if (frameChanged && curFrame && p.sprite) {
          const px = this.world.worldToPixel(p.wx, p.wy);
          p.sprite.texture = curFrame.tex;
          p.sprite.x = Math.round(px.x - curFrame.origin.x);
          p.sprite.y = Math.round(px.y - curFrame.origin.y);
        }
        const near = Math.hypot(p.wx - this.playerBody.x, p.wy - this.playerBody.y) < 68;
        const targetAlpha = near ? 1 : 0;
        p.hint.alpha += (targetAlpha - p.hint.alpha) * hintBlend;
      }
    }

    // Update NPC speech bubbles & Skill Particles
    for (let i = this.activeNpcBubbles.length - 1; i >= 0; i--) {
      const b = this.activeNpcBubbles[i];
      b.remainingMs -= deltaMs;
      if (b.remainingMs <= 0) {
        b.node.parent?.removeChild(b.node);
        b.node.destroy({ children: true, texture: false, textureSource: false });
        this.activeNpcBubbles.splice(i, 1);
      }
    }
    this.skills.update(deltaMs);

    // Frame-rate independent exponential camera follow clamped to map bounds
    this.camX += (playerPx.x - this.camX) * (1 - Math.exp(-7.5 * dt));
    this.camY += (playerPx.y - 45 - this.camY) * (1 - Math.exp(-6.5 * dt));
    this.syncCameraAndBackground(dt);

    // Periodically push player position to runtime store for MiniMap dot (10Hz, guarded by displacement)
    if (simTimeMs - this.lastPosSyncMs >= 100) {
      this.lastPosSyncMs = simTimeMs;
      this.syncPlayerWorldPos(this.playerBody.x, this.playerBody.y, false);
    }

    const rawCdRatio = this.skillCooldownMs > 0 ? Math.min(1, this.skillCooldownMs / 560) : 0;
    const quantCd = rawCdRatio === 0 ? 0 : Math.round(rawCdRatio * 20) / 20;
    if (quantCd !== this.lastSkillRatio) {
      this.lastSkillRatio = quantCd;
      latestRuntime.setSkillCooldownRatio(quantCd);
    }
  };

  private syncCameraAndBackground(dt: number): void {
    if (!this.world) return;
    const runtime = useRuntimeStore.getState();
    const isMobile = runtime.isMobileMode;
    const targetZoom =
      isMobile && runtime.mobileDrawer === 'wardrobe'
        ? (runtime.wardrobeFocusZoom ?? runtime.stageZoom)
        : isMobile
          ? runtime.stageZoom
          : 1;

    if (dt <= 0) {
      this.currentZoom = targetZoom;
    } else {
      this.currentZoom += (targetZoom - this.currentZoom) * (1 - Math.exp(-8 * dt));
      if (Math.abs(targetZoom - this.currentZoom) < 0.002) {
        this.currentZoom = targetZoom;
      }
    }

    const zoom = this.currentZoom;
    this.worldContainer.scale.set(zoom);
    this.parallaxBack.backContainer.scale.set(zoom);
    this.parallaxBack.frontContainer.scale.set(zoom);

    const viewW = this.app.screen.width;
    const viewH = this.app.screen.height;
    const imgW = this.world.bounds.imgWidth;
    const imgH = this.world.bounds.imgHeight;
    const scaledW = imgW * zoom;
    const scaledH = imgH * zoom;
    const isLandscape = runtime.isMobileLandscape;
    const isWardrobeOpen = isMobile && runtime.mobileDrawer === 'wardrobe';
    const anchorX =
      isWardrobeOpen && isLandscape
        ? Math.max(80, (viewW - Math.min(440, viewW * 0.54)) / 2)
        : viewW / 2;
    const anchorY = isWardrobeOpen
      ? isLandscape
        ? viewH * 0.56
        : viewH * 0.23
      : isMobile
        ? isLandscape
          ? viewH * 0.54
          : viewH * 0.43
        : viewH * 0.5;

    let offsetX = anchorX - this.camX * zoom;
    let offsetY = anchorY - this.camY * zoom;

    if (scaledW > viewW) {
      offsetX = Math.min(0, Math.max(viewW - scaledW, offsetX));
    } else {
      offsetX = (viewW - scaledW) / 2;
    }

    if (scaledH > viewH) {
      offsetY = Math.min(0, Math.max(viewH - scaledH, offsetY));
    } else {
      offsetY = (viewH - scaledH) / 2;
    }

    const shake = detectReducedMotion() ? { x: 0, y: 0 } : this.skills.getShakeOffset();
    const worldScreenX = offsetX + shake.x;
    const worldScreenY = offsetY + shake.y;
    this.worldContainer.x = Math.round(worldScreenX);
    this.worldContainer.y = Math.round(worldScreenY);

    const camWorldX = (viewW / 2 - worldScreenX) / zoom - this.world.bounds.originX;
    const camWorldY = (viewH / 2 - worldScreenY) / zoom - this.world.bounds.originY;
    this.parallaxBack.update(camWorldX, camWorldY, viewW / zoom, viewH / zoom, dt);

    if (this.activeTilesMeta && dt > 0) {
      void this.updateVisibleMapTiles(this.mapLoadVersion);
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.flushFadeResolvers();
    if (this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
    this.input.detach();
    for (const unsub of this.unsubscribers) unsub();
    this.unsubscribers = [];
    this.clearPortalLayer();
    this.clearNpcLayer();
    this.parallaxBack.destroy();
    this.bots.destroy();
    this.mobs.destroy();
    this.pet.destroy();
    this.skills.destroy();
    this.playerDoll?.destroy();
    if (this.app.renderer) {
      this.app.ticker.remove(this.onTick);
      this.app.destroy(
        { removeView: true, releaseGlobalResources: false },
        { children: true, texture: false, textureSource: false },
      );
    }
  }
}
