import 'pixi.js/gif';
import { Application, Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import { GifSprite } from 'pixi.js/gif';
import { useGameStore } from '../store/useGameStore';
import type { MapData } from '../types/assets';
import { assetLoader, resolveRelativeToJson } from './AssetLoader';
import { audioManager } from './AudioManager';
import { FootholdWorld, type PhysicsBody } from './FootholdPhysics';
import { InputManager } from './InputManager';
import { MapBackgroundRenderer } from './MapBackgroundLayer';
import { MobSpawnerSystem } from './MobSpawnerSystem';
import { NostalgiaBotSystem } from './NostalgiaBotSystem';
import { PaperDollRenderer } from './PaperDollRenderer';
import { PetFollowerSystem } from './PetFollowerSystem';
import { buildPixelChatBalloon, prewarmUiAtlas } from './PixelUiFactory';
import { SkillEffectSystem } from './SkillEffectSystem';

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
  private wildRespawnTimerMs = 0;
  private activeNpcBubbles: { node: Container; remainingMs: number }[] = [];
  private mapLoadVersion = 0;
  private destroyed = false;
  private unsubscribers: (() => void)[] = [];

  constructor(hostEl: HTMLElement) {
    this.hostEl = hostEl;
    this.app = new Application();
    this.mobs = new MobSpawnerSystem((count) => {
      useGameStore.getState().setActiveMobCount(count);
    });
    this.input = new InputManager({
      isBlocked: () => useGameStore.getState().activeModal !== 'none',
      onToggleHud: () => useGameStore.getState().toggleHudHidden(),
      onToggleDebug: () => useGameStore.getState().toggleDebugFootholds(),
      onToggleWorldMap: () => {
        const s = useGameStore.getState();
        if (s.activeModal === 'worldmap') {
          audioManager.playSfx('bt_click');
          s.setActiveModal('none');
        } else if (s.activeModal === 'none') {
          audioManager.playSfx('bt_click');
          s.setActiveModal('worldmap');
        }
      },
      onEscapeModal: () => {
        const s = useGameStore.getState();
        if (s.activeModal !== 'none') {
          audioManager.playSfx('bt_click');
          s.setActiveModal('none');
        }
      },
    });
  }

  async init(): Promise<void> {
    await this.app.init({
      resizeTo: this.hostEl,
      background: '#1a273a',
      antialias: false,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      preference: 'webgl',
    });

    if (this.destroyed) {
      this.app.destroy({ removeView: true }, { children: true });
      return;
    }

    this.hostEl.appendChild(this.app.canvas);
    this.app.renderer.events.cursorStyles.default = "url('/assets/ui/cursor_idle.png') 0 3, auto";
    this.app.renderer.events.cursorStyles.pointer = "url('/assets/ui/cursor_hover.png') 3 6, pointer";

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
    this.playerDoll = new PaperDollRenderer(state.appearance, state.playerName);
    this.playerLayer.addChild(this.playerDoll.root);

    // Sync initial volumes & bot visibility
    audioManager.setVolumes(state.bgmVolume, state.sfxVolume, state.muted);
    this.bots.setEnabled(state.botsEnabled);
    this.debugLayer.visible = state.debugFootholds;

    // Bind Zustand store subscriptions & preload portal / projectile / skill / UI / pet assets
    prewarmUiAtlas();
    this.skills.prewarmCombatProjectiles();
    this.skills.prewarmSkillEffects();
    void this.pet.setPet(state.appearance.petId);
    await this.prewarmPortalFrames();
    this.bindStoreSubscriptions();
    this.input.attach();

    // Load initial map
    await this.loadMap(state.currentMapId);

    // Start frame loop
    this.app.ticker.add(this.onTick);
  }

  private bindStoreSubscriptions(): void {
    let prevMapId = useGameStore.getState().currentMapId;
    let prevAppearance = useGameStore.getState().appearance;
    let prevName = useGameStore.getState().playerName;
    let prevBotsEnabled = useGameStore.getState().botsEnabled;
    let prevDebug = useGameStore.getState().debugFootholds;
    let prevModal = useGameStore.getState().activeModal;
    let prevSitSig = useGameStore.getState().sitToggleSignal;
    let prevMobSig = useGameStore.getState().mobSpawnSignal;
    let prevBossSig = useGameStore.getState().bossSpawnSignal;
    let prevClearSig = useGameStore.getState().mobClearSignal;
    let prevBgmVol = useGameStore.getState().bgmVolume;
    let prevSfxVol = useGameStore.getState().sfxVolume;
    let prevMuted = useGameStore.getState().muted;

    const unsub = useGameStore.subscribe((s) => {
      if (s.currentMapId !== prevMapId) {
        prevMapId = s.currentMapId;
        void this.loadMap(s.currentMapId);
      }

      if (s.appearance !== prevAppearance) {
        const prevPetId = prevAppearance.petId;
        prevAppearance = s.appearance;
        this.playerDoll?.setAppearance(s.appearance);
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
        this.bots.setEnabled(s.botsEnabled);
      }

      if (s.debugFootholds !== prevDebug) {
        prevDebug = s.debugFootholds;
        this.debugLayer.visible = s.debugFootholds;
      }

      // Switch to Cash Shop BGM when opening Cash Shop!
      if (s.activeModal !== prevModal) {
        const wasShop = prevModal === 'cashshop';
        const isShop = s.activeModal === 'cashshop';
        prevModal = s.activeModal;
        if (isShop && !wasShop) {
          const shopBgm = s.manifest?.audio?.bgm?.cashshop;
          if (shopBgm) void audioManager.playBgm(shopBgm);
        } else if (wasShop && !isShop) {
          const mapEntry = s.manifest?.maps.find((m) => m.id === s.currentMapId);
          if (mapEntry?.bgmPath) void audioManager.playBgm(mapEntry.bgmPath);
        }
      }

      if (s.sitToggleSignal !== prevSitSig) {
        prevSitSig = s.sitToggleSignal;
        this.tryToggleSitting();
      }

      if (s.mobSpawnSignal !== prevMobSig) {
        prevMobSig = s.mobSpawnSignal;
        if (this.world) {
          void this.mobs.spawnPack(
            this.world,
            s.manifest,
            this.playerBody.x,
            this.playerBody.y,
            false,
          );
        }
      }

      if (s.bossSpawnSignal !== prevBossSig) {
        prevBossSig = s.bossSpawnSignal;
        if (this.world) {
          void this.mobs.spawnPack(
            this.world,
            s.manifest,
            this.playerBody.x,
            this.playerBody.y,
            true,
          );
        }
      }

      if (s.mobClearSignal !== prevClearSig) {
        prevClearSig = s.mobClearSignal;
        this.mobs.clear();
      }

      if (s.bgmVolume !== prevBgmVol || s.sfxVolume !== prevSfxVol || s.muted !== prevMuted) {
        prevBgmVol = s.bgmVolume;
        prevSfxVol = s.sfxVolume;
        prevMuted = s.muted;
        audioManager.setVolumes(s.bgmVolume, s.sfxVolume, s.muted);
      }
    });

    this.unsubscribers.push(unsub);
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

  async loadMap(mapId: number): Promise<void> {
    const loadVersion = ++this.mapLoadVersion;
    const hadPrevMap = this.currentMapData !== null;
    this.alertUntilMs = 0;
    this.ladderVisualOffsetX = 0;
    this.wildRespawnTimerMs = 0;
    this.isWarping = false;
    this.playerDoll?.cancelAttack();

    const state = useGameStore.getState();
    const manifest = state.manifest;
    const mapEntry = manifest?.maps.find((m) => m.id === mapId);

    // Fetch next map data while optionally fading out the old map
    const [loaded] = await Promise.all([
      manifest ? assetLoader.loadMapData(mapId) : Promise.resolve(null),
      hadPrevMap ? this.fadeTo(1, 170) : Promise.resolve(),
    ]);
    if (this.destroyed || loadVersion !== this.mapLoadVersion) return;

    this.parallaxBack.clear();
    this.mapBgLayer.removeChildren();
    this.clearPortalLayer();
    this.clearNpcLayer();
    this.debugLayer.removeChildren();
    this.mobs.clear();
    this.skills.clear();
    this.bots.clear();

    let mapData: MapData;
    let imgWidth = 1800;
    let imgHeight = 820;

    if (loaded?.data) {
      mapData = loaded.data;
      if (loaded.texture) {
        const bg = new Sprite(loaded.texture);
        imgWidth = loaded.texture.width;
        imgHeight = loaded.texture.height;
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

    state.setCurrentMapBounds({
      mapId,
      originX: this.world.bounds.originX,
      originY: this.world.bounds.originY,
      imgWidth: this.world.bounds.imgWidth,
      imgHeight: this.world.bounds.imgHeight,
    });
    state.setPlayerWorldPos(spawn.x, spawn.y);

    // Load authentic parallax background & foreground overlay layers
    if (mapData.backgrounds?.length) {
      await this.parallaxBack.load(mapData.backgrounds);
      if (this.destroyed || loadVersion !== this.mapLoadVersion) return;
    }

    // Snap camera immediately to player
    const px = this.world.worldToPixel(spawn.x, spawn.y);
    this.camX = px.x;
    this.camY = px.y;
    this.syncCameraAndBackground(0);

    // Render debug footholds / ladders / portals
    this.buildDebugOverlay();
    this.buildTownPortals();
    void this.buildTownNpcs(mapData, loadVersion);

    // Snap pet to player & spawn bots (town) or wild field mobs (hunting grounds)
    this.pet.snapToPlayer(this.world, spawn.x, spawn.y, this.playerBody.facing);
    if (this.isWildMap(mapId)) {
      void this.mobs.spawnWildField(this.world, manifest, mapId, 10);
    } else {
      this.bots.spawnForMap(this.world, manifest);
    }

    // Play town BGM (unless Cash Shop modal is currently open)
    if (mapEntry?.bgmPath && useGameStore.getState().activeModal !== 'cashshop') {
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
    this.pet.snapToPlayer(this.world, this.playerBody.x, this.playerBody.y, this.playerBody.facing);
    const destPx = this.world.worldToPixel(this.playerBody.x, this.playerBody.y);
    this.camX = destPx.x;
    this.camY = destPx.y;
    this.syncCameraAndBackground(0);
    useGameStore.getState().setPlayerWorldPos(this.playerBody.x, this.playerBody.y);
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
    const manifest = useGameStore.getState().manifest;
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
    const entry = useGameStore.getState().manifest?.maps.find((m) => m.id === mapId);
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

  private async buildTownNpcs(mapData: MapData, loadVersion: number): Promise<void> {
    if (!this.world || this.destroyed || loadVersion !== this.mapLoadVersion) return;
    const manifest = useGameStore.getState().manifest;
    if (!manifest?.npcs?.length) return;
    const availableNpcIds = new Set(manifest.npcs.map((n) => n.id));
    const seen = new Set<number>();

    for (const placement of mapData.npcs ?? []) {
      if (this.destroyed || loadVersion !== this.mapLoadVersion) return;
      if (placement.hidden || !availableNpcIds.has(placement.id) || seen.has(placement.id)) continue;
      seen.add(placement.id);
      const meta = await assetLoader.loadNpcMeta(placement.id);
      if (this.destroyed || loadVersion !== this.mapLoadVersion) return;
      if (!meta?.data.stand) continue;
      const gifSource = await assetLoader.loadGif(
        resolveRelativeToJson(meta.basePath, meta.data.stand),
      );
      if (this.destroyed || loadVersion !== this.mapLoadVersion) return;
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
        if (useGameStore.getState().activeModal !== 'none') return;
        audioManager.playSfx('bt_click');
        const lower = npcName.toLowerCase();
        if (lower.includes('gacha')) {
          this.showNpcBubble(holder, '来试试手气吧！本期百宝箱塞满绝版椅子~');
          useGameStore.getState().setActiveModal('gacha');
        } else if (lower.includes('cody') || lower.includes('nana')) {
          this.showNpcBubble(holder, '想换个经典 079 发型还是染色？交给我吧！');
          useGameStore.getState().setActiveModal('salon');
        } else if (lower.includes('spinel') || lower.includes('cassandra') || lower.includes('gaga')) {
          this.showNpcBubble(holder, '免费试衣间全场点装随便挑，随时保存穿搭！');
          useGameStore.getState().setActiveModal('cashshop');
        } else {
          this.showNpcBubble(holder, '欢迎回到 079 冒险岛！听歌逛街或去训练场刷怪都可以哦~');
          useGameStore
            .getState()
            .pushMegaphone(`[${npcName}] 欢迎回到 079 冒险岛！逛街听歌累了就坐下休息吧~`, 'blue');
        }
      });

      const px = this.world.worldToPixel(placement.x, placement.y);
      holder.x = Math.round(px.x);
      holder.y = Math.round(px.y);
      this.npcLayer.addChild(holder);
    }
  }

  private tryToggleSitting(): void {
    const state = useGameStore.getState();
    if (state.isSitting) {
      state.setSitting(false);
      return;
    }
    if (!this.playerBody.onGround || this.playerBody.onLadder) {
      return;
    }
    state.setSitting(true);
    this.playerBody.vx = 0;
    this.bots.reactToPlayer('sit', this.playerBody.x, this.playerBody.y);
  }

  private onTick = (ticker: { deltaMS: number }): void => {
    if (this.destroyed || !this.world || !this.playerDoll) return;
    const deltaMs = Math.min(50, ticker.deltaMS);
    const dt = deltaMs / 1000;
    const nowMs = performance.now();
    const state = useGameStore.getState();
    const snap = this.input.consumeSnapshot();

    // Update cooldowns & fade overlay
    this.stepFade(deltaMs);
    if (this.skillCooldownMs > 0) this.skillCooldownMs = Math.max(0, this.skillCooldownMs - deltaMs);
    if (this.teleportCooldownMs > 0) {
      this.teleportCooldownMs = Math.max(0, this.teleportCooldownMs - deltaMs);
    }
    if (this.portalCooldownMs > 0) {
      this.portalCooldownMs = Math.max(0, this.portalCooldownMs - deltaMs);
    }

    // Expressions (F1~F7 or 1~7)
    if (snap.expressionJustPressed) {
      state.triggerExpression(snap.expressionJustPressed, 3500);
    }
    const activeExpr =
      state.expression !== 'default' && Date.now() < state.expressionUntil
        ? state.expression
        : 'default';
    this.playerDoll.setExpression(activeExpr);

    // Toggle sitting on chair (C)
    if (snap.sitJustPressed) {
      this.tryToggleSitting();
    }

    // Stand up automatically if player moves, jumps, attacks, casts skills, or teleports while sitting
    let isSitting = useGameStore.getState().isSitting;
    if (
      isSitting &&
      (snap.left ||
        snap.right ||
        snap.jumpJustPressed ||
        snap.attackJustPressed ||
        snap.skillJustPressed ||
        (state.job === 'magician' && snap.teleportJustPressed))
    ) {
      state.setSitting(false);
      isSitting = false;
    }

    // Magician Teleport (Q)
    if (
      !isSitting &&
      state.job === 'magician' &&
      snap.teleportJustPressed &&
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

      const targetX = Math.max(
        this.world.bounds.minX + 30,
        Math.min(this.world.bounds.maxX - 30, this.playerBody.x + (dirY === 0 ? dirX * 150 : 0)),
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
          this.playerBody.ladderCooldownUntil = nowMs + 220;
        } else if (wasOnLadder) {
          // Detach cleanly from ladder even when no upper platform exists
          this.playerBody.onLadder = null;
          this.playerBody.onGround = false;
          this.playerBody.footholdId = null;
          this.playerBody.vy = 0;
          this.playerBody.ladderCooldownUntil = nowMs + 220;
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
          this.playerBody.ladderCooldownUntil = nowMs + 220;
        } else if (wasOnLadder) {
          this.playerBody.onLadder = null;
          this.playerBody.onGround = false;
          this.playerBody.footholdId = null;
          this.playerBody.vy = 0;
          this.playerBody.ladderCooldownUntil = nowMs + 220;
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
          this.playerBody.ladderCooldownUntil = nowMs + 220;
        } else {
          this.playerBody.x = targetX;
          this.playerBody.onGround = false;
          this.playerBody.footholdId = null;
          this.playerBody.onLadder = null;
          this.playerBody.vx = 0;
          this.playerBody.vy = 0;
          this.playerBody.ladderCooldownUntil = nowMs + 220;
        }
      }

      const newPx = this.world.worldToPixel(this.playerBody.x, this.playerBody.y);
      this.skills.spawnTeleport(newPx.x, newPx.y);
      audioManager.playSfx(audioManager.hasSfx('skill_teleport') ? 'skill_teleport' : 'jump');
    }

    // Step player physics (lock ground horizontal/jump inputs while ground attack animates)
    if (!isSitting && !this.isWarping) {
      const prevWorldX = this.playerBody.x;
      const groundAttackLocked = this.playerBody.onGround && this.playerDoll.isAttackPlaying();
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
              jumpJustPressed: snap.jumpJustPressed,
              canDoubleJump: state.job === 'thief',
            },
        dt,
        nowMs,
      );

      if (stepRes.ladderAttached) {
        this.ladderVisualOffsetX = prevWorldX - this.playerBody.x;
      } else if (this.ladderVisualOffsetX !== 0) {
        this.ladderVisualOffsetX *= Math.max(0, 1 - dt * 22);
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

    // Basic Attack (Ctrl / X) & Signature Job Skill (W / Shift)
    if (!isSitting && !this.playerBody.onLadder && !this.isWarping) {
      if (snap.attackJustPressed && !this.playerDoll.isAttackPlaying()) {
        const isProne = this.playerBody.onGround && snap.down && !snap.up;
        if (!isProne) {
          if (snap.left && !snap.right) this.playerBody.facing = -1;
          else if (snap.right && !snap.left) this.playerBody.facing = 1;
        }
        this.alertUntilMs = nowMs + 3500;
        const worldRef = this.world;
        if (isProne) {
          this.playerDoll.playAttack({
            pose: 'proneStab',
            onStrike: ({ profile }) => {
              if (this.destroyed || this.world !== worldRef) return;
              const swingSfx = audioManager.hasSfx(profile.sfxKey)
                ? profile.sfxKey
                : profile.archetype === 'crossbow'
                  ? 'weapon_bow'
                  : 'weapon_swordS';
              audioManager.playSfx(swingSfx);
              this.mobs.damageArea(
                worldRef,
                this.playerBody.x + this.playerBody.facing * 48,
                this.playerBody.y - 12,
                48,
                22,
                420,
                1,
              );
            },
          });
        } else {
          this.playerDoll.playAttack({
            onStrike: ({ profile }) => {
              if (this.destroyed || this.world !== worldRef) return;
              const swingSfx = audioManager.hasSfx(profile.sfxKey)
                ? profile.sfxKey
                : profile.archetype === 'crossbow'
                  ? 'weapon_bow'
                  : 'weapon_swordL';
              audioManager.playSfx(swingSfx);
              if (profile.projectile) {
                const p = worldRef.worldToPixel(this.playerBody.x, this.playerBody.y);
                this.skills.spawnBasicProjectile(profile.projectile, p.x, p.y, this.playerBody.facing);
              }
              const hb = profile.hitbox;
              this.mobs.damageArea(
                worldRef,
                this.playerBody.x + this.playerBody.facing * hb.offsetX,
                this.playerBody.y + hb.offsetY,
                hb.halfW,
                hb.halfH,
                480,
                1,
              );
            },
          });
        }
      }

      if (snap.skillJustPressed && this.skillCooldownMs <= 0) {
        if (snap.left && !snap.right) this.playerBody.facing = -1;
        else if (snap.right && !snap.left) this.playerBody.facing = 1;
        this.skillCooldownMs = 560;
        this.alertUntilMs = nowMs + 3500;
        const worldRef = this.world;
        const activeJob = state.job;
        this.playerDoll.playAttack({
          speedMultiplier: 0.85,
          onStrike: () => {
            if (this.destroyed || this.world !== worldRef) return;
            const skillSfx = `skill_${activeJob}`;
            if (audioManager.hasSfx(skillSfx)) {
              audioManager.playSfx(skillSfx);
            }
            const p = worldRef.worldToPixel(this.playerBody.x, this.playerBody.y);
            this.skills.spawnJobSkill(activeJob, p.x, p.y, this.playerBody.facing);
            const isAoe = activeJob === 'magician' || activeJob === 'warrior';
            this.mobs.damageArea(
              worldRef,
              isAoe ? this.playerBody.x : this.playerBody.x + this.playerBody.facing * 140,
              this.playerBody.y - 24,
              isAoe ? 240 : 170,
              isAoe ? 140 : 80,
              920,
              activeJob === 'thief' || activeJob === 'bowman' ? 3 : 2,
              `${activeJob}_hit`,
            );
          },
        });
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
      snap.portalJustPressed &&
      this.portalCooldownMs <= 0 &&
      this.currentMapData
    ) {
      const validIds = new Set((state.manifest?.maps ?? []).map((m) => m.id));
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
            return;
          }
          this.portalCooldownMs = 800;
          audioManager.playSfx('portal');
          state.setCurrentMapId(portal.toMap);
          return;
        }
      }
    }

    // Update Player Paper-Doll Pose & Position
    this.playerDoll.setFacing(this.playerBody.facing);
    if (isSitting) {
      this.alertUntilMs = 0;
      this.playerDoll.cancelAttack();
      this.playerDoll.setPose('sit');
    } else if (this.playerBody.onLadder) {
      this.alertUntilMs = 0;
      this.playerDoll.cancelAttack();
      this.playerDoll.setPose(this.playerBody.onLadder.isLadder ? 'ladder' : 'rope');
    } else if (!this.playerDoll.isAttackPlaying()) {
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
      } else if (nowMs < this.alertUntilMs) {
        this.playerDoll.setPose('alert');
      } else {
        this.playerDoll.setPose(this.playerDoll.getStandPose());
      }
    }

    const playerPx = this.world.worldToPixel(this.playerBody.x, this.playerBody.y);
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
      for (const p of this.activePortals) {
        if (frameChanged && curFrame && p.sprite) {
          const px = this.world.worldToPixel(p.wx, p.wy);
          p.sprite.texture = curFrame.tex;
          p.sprite.x = Math.round(px.x - curFrame.origin.x);
          p.sprite.y = Math.round(px.y - curFrame.origin.y);
        }
        const near = Math.hypot(p.wx - this.playerBody.x, p.wy - this.playerBody.y) < 68;
        const targetAlpha = near ? 1 : 0;
        p.hint.alpha += (targetAlpha - p.hint.alpha) * Math.min(1, dt * 10);
      }
    }

    // Update NPC speech bubbles, Bots, Mobs, Pet & Skill Particles
    for (let i = this.activeNpcBubbles.length - 1; i >= 0; i--) {
      const b = this.activeNpcBubbles[i];
      b.remainingMs -= deltaMs;
      if (b.remainingMs <= 0) {
        b.node.parent?.removeChild(b.node);
        b.node.destroy({ children: true, texture: false, textureSource: false });
        this.activeNpcBubbles.splice(i, 1);
      }
    }
    if (this.currentMapData && this.isWildMap(this.currentMapData.id)) {
      this.wildRespawnTimerMs += deltaMs;
      if (this.wildRespawnTimerMs >= 10000) {
        this.wildRespawnTimerMs = 0;
        if (state.activeMobCount < 6) {
          void this.mobs.spawnWildField(this.world, state.manifest, this.currentMapData.id, 10);
        }
      }
    }
    this.bots.update(this.world, deltaMs, nowMs);
    this.mobs.update(this.world, this.playerBody.x, this.playerBody.y, deltaMs, nowMs);
    this.pet.update(this.world, this.playerBody, deltaMs, (wx, wy) => this.mobs.tryPickup(wx, wy));
    this.skills.update(deltaMs);

    // Smooth camera follow clamped to map bounds
    this.camX += (playerPx.x - this.camX) * Math.min(1, dt * 7.5);
    this.camY += (playerPx.y - 45 - this.camY) * Math.min(1, dt * 6.5);
    this.syncCameraAndBackground(dt);

    // Periodically push player position to store for MiniMap dot (10Hz)
    if (nowMs - this.lastPosSyncMs > 100) {
      this.lastPosSyncMs = nowMs;
      state.setPlayerWorldPos(this.playerBody.x, this.playerBody.y);
    }
  };

  private syncCameraAndBackground(dt: number): void {
    if (!this.world) return;
    const viewW = this.app.screen.width;
    const viewH = this.app.screen.height;
    const imgW = this.world.bounds.imgWidth;
    const imgH = this.world.bounds.imgHeight;
    let offsetX = viewW / 2 - this.camX;
    let offsetY = viewH / 2 - this.camY;

    if (imgW > viewW) {
      offsetX = Math.min(0, Math.max(viewW - imgW, offsetX));
    } else {
      offsetX = (viewW - imgW) / 2;
    }

    if (imgH > viewH) {
      offsetY = Math.min(0, Math.max(viewH - imgH, offsetY));
    } else {
      offsetY = (viewH - imgH) / 2;
    }

    const shake = this.skills.getShakeOffset();
    const worldScreenX = offsetX + shake.x;
    const worldScreenY = offsetY + shake.y;
    this.worldContainer.x = Math.round(worldScreenX);
    this.worldContainer.y = Math.round(worldScreenY);

    const camWorldX = viewW / 2 - worldScreenX - this.world.bounds.originX;
    const camWorldY = viewH / 2 - worldScreenY - this.world.bounds.originY;
    this.parallaxBack.update(camWorldX, camWorldY, viewW, viewH, dt);
  }

  destroy(): void {
    this.destroyed = true;
    this.flushFadeResolvers();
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
