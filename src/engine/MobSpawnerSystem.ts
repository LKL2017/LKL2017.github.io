import 'pixi.js/gif';
import { Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import { GifSprite, type GifSource } from 'pixi.js/gif';
import type { AssetManifest, ManifestMobEntry } from '../types/assets';
import { assetLoader, resolveRelativeToJson } from './AssetLoader';
import { audioManager } from './AudioManager';
import { createDamagePopupNode, prewarmBasicEffects } from './DamageNumberRenderer';
import type { FootholdWorld, PhysicsBody } from './FootholdPhysics';

type MobAnimState = 'stand' | 'move' | 'hit1' | 'die1';

const MOB_CLASSIC_DROPS: Record<number, number> = {
  100100: 4000019, // 绿蜗牛 -> 绿蜗牛壳
  100101: 4000000, // 蓝蜗牛 -> 蓝蜗牛壳
  210100: 4000004, // 绿水灵 -> 绿水灵珠
  1210100: 4000002, // 漂漂猪 -> 蝴蝶结
  1210101: 4000002, // 缎带肥肥 -> 蝴蝶结
  1210102: 4000001, // 花蘑菇 -> 橙蘑菇盖
  1110100: 4000001, // 绿蘑菇 -> 橙蘑菇盖
  2110200: 4000015, // 刺蘑菇 -> 刺蘑菇盖
  2230101: 4000012, // 僵尸蘑菇 -> 僵尸蘑菇盖
  6130101: 4000001, // 蘑菇王 -> 橙蘑菇盖
};

const WILD_MAP_POOLS: Record<number, number[]> = {
  104040000: [100100, 100101, 210100, 1210102, 1110100], // 射手村训练场 I
  104010001: [1210100, 1210101], // 猪的海岸
};

interface ActiveMob {
  id: number;
  name: string;
  isBoss: boolean;
  hp: number;
  maxHp: number;
  body: PhysicsBody;
  root: Container;
  visualHolder: Container;
  hpBar: Graphics;
  animSources: Partial<Record<MobAnimState, GifSource | null>>;
  activeAnim: MobAnimState | 'fallback';
  activeGif: GifSprite | null;
  moveDir: -1 | 0 | 1;
  aiTimerMs: number;
  hitAnimMs: number;
  hitFlashMs: number;
  dyingMs: number;
  dyingTotalMs: number;
}

interface PendingDamage {
  delayMs: number;
  px: number;
  py: number;
  amount: number;
  isCrit: boolean;
}

interface GroundDrop {
  x: number;
  y: number;
  vy: number;
  kind: 'meso' | 'maple' | 'etc';
  sprite: Sprite | Graphics;
  spinFrames?: Texture[];
  spinFrameIdx?: number;
  spinElapsedMs?: number;
  spinDelayMs?: number;
  ageMs: number;
  pickedByPlayer: boolean;
}

interface FloatingDamage {
  node: Container;
  vy: number;
  ageMs: number;
  lifetimeMs: number;
  startScale: number;
}

interface HitSpark {
  sprite: Sprite;
  textures: Texture[];
  delays: number[];
  origins: { x: number; y: number }[];
  anchorX: number;
  anchorY: number;
  frameIdx: number;
  elapsedMs: number;
}

/**
 * Town "Monster Summoning Sack" (怪物召唤袋):
 * Spawns classic 079 mobs around the player on demand, supports knockback,
 * nostalgic damage popups, and meso / maple-leaf drops picked up with Z.
 */
export class MobSpawnerSystem {
  readonly layer = new Container();
  private readonly mobLayer = new Container();
  private readonly dropLayer = new Container();
  private readonly damageLayer = new Container();

  private mobs: ActiveMob[] = [];
  private drops: GroundDrop[] = [];
  private damages: FloatingDamage[] = [];
  private pendingDamages: PendingDamage[] = [];
  private hitSparks: HitSpark[] = [];
  private texCache = new Map<string, Texture>();
  private texturesWarmed = false;
  private wildSpawning = false;
  private spawnVersion = 0;
  private onCountChange?: (count: number) => void;

  constructor(onCountChange?: (count: number) => void) {
    this.onCountChange = onCountChange;
    this.layer.addChild(this.mobLayer, this.dropLayer, this.damageLayer);
    this.ensureCombatTextures();
  }

  private ensureCombatTextures(): void {
    if (this.texturesWarmed) return;
    const effects = assetLoader.getBasicEffects();
    const combat = assetLoader.getCombatItems();
    const skills = assetLoader.getSkillEffects();
    if (!effects && !combat && !skills) return;
    this.texturesWarmed = true;
    prewarmBasicEffects();

    const files = new Set<string>();
    if (effects) {
      for (const arr of [
        effects.digits.noRed0,
        effects.digits.noRed1,
        effects.digits.noCri0,
        effects.digits.noCri1,
      ]) {
        for (const f of arr ?? []) if (f?.file) files.add(f.file);
      }
      if (effects.critBadge?.file) files.add(effects.critBadge.file);
      for (const frames of Object.values(effects.hitSparks ?? {})) {
        for (const f of frames) if (f?.file) files.add(f.file);
      }
    }
    if (skills?.animations) {
      for (const [key, frames] of Object.entries(skills.animations)) {
        if (key.endsWith('_hit')) {
          for (const f of frames) if (f?.file) files.add(f.file);
        }
      }
    }
    if (combat) {
      for (const tier of combat.mesos ?? []) {
        for (const f of tier) if (f?.file) files.add(f.file);
      }
      for (const d of Object.values(combat.drops ?? {})) {
        if (d?.file) files.add(d.file);
      }
    }
    for (const file of files) {
      void assetLoader.loadTexture(file).then((tex) => {
        if (tex && !tex.destroyed) this.texCache.set(file, tex);
      });
    }
  }

  private destroyNode(node: Container): void {
    node.destroy({ children: true, texture: false, textureSource: false });
  }

  private destroyMobRoot(mob: ActiveMob): void {
    for (const child of [...mob.visualHolder.children]) {
      if (child instanceof GifSprite) {
        mob.visualHolder.removeChild(child);
        child.destroy(false);
      }
    }
    mob.activeGif = null;
    mob.root.destroy({ children: true });
  }

  private resolveMobAnimSource(
    sources: Partial<Record<MobAnimState, GifSource | null>>,
    desired: MobAnimState,
  ): GifSource | null {
    const order: Record<MobAnimState, MobAnimState[]> = {
      stand: ['stand', 'move'],
      move: ['move', 'stand'],
      hit1: ['hit1', 'stand', 'move'],
      die1: ['die1', 'hit1', 'stand', 'move'],
    };
    for (const key of order[desired]) {
      const src = sources[key];
      if (src) return src;
    }
    return null;
  }

  private setMobAnim(mob: ActiveMob, nextAnim: MobAnimState): void {
    if (mob.activeAnim === nextAnim && mob.activeGif) return;
    const source = this.resolveMobAnimSource(mob.animSources, nextAnim);
    if (!source) return;

    if (mob.activeGif) {
      mob.visualHolder.removeChild(mob.activeGif);
      mob.activeGif.destroy(false);
      mob.activeGif = null;
    }

    const gif = new GifSprite({
      source,
      autoPlay: true,
      loop: nextAnim !== 'die1',
    });
    gif.anchor.set(0.5, 1);
    mob.visualHolder.addChild(gif);
    mob.activeAnim = nextAnim;
    mob.activeGif = gif;
  }

  async spawnPack(
    world: FootholdWorld,
    manifest: AssetManifest | null,
    centerX: number,
    centerY: number,
    bossOnly = false,
  ): Promise<void> {
    const version = this.spawnVersion;
    this.ensureCombatTextures();
    const mobList = manifest?.mobs ?? [];
    const regularPool = mobList.filter((m) => m.id !== 6130101);
    const bossEntry = mobList.find((m) => m.id === 6130101) ?? mobList[mobList.length - 1];

    const count = bossOnly ? 1 : 6;
    for (let i = 0; i < count; i++) {
      if (version !== this.spawnVersion || this.mobs.length >= 24) break;
      const offsetX = bossOnly ? 120 : (i - (count - 1) / 2) * 75 + (Math.random() - 0.5) * 35;
      const spawnX = Math.max(
        world.bounds.minX + 40,
        Math.min(world.bounds.maxX - 40, centerX + offsetX),
      );
      const landing = world.findFootholdBelow(spawnX, centerY - 120);
      const spawnY = landing ? landing.y : centerY;
      const entry: ManifestMobEntry | undefined = bossOnly
        ? bossEntry
        : regularPool.length > 0
          ? regularPool[Math.floor(Math.random() * regularPool.length)]
          : mobList[0];

      await this.spawnSingleMob(world, entry, spawnX, spawnY, landing?.fh.id ?? null, bossOnly, version);
      if (version !== this.spawnVersion) return;
    }

    if (version === this.spawnVersion) {
      this.onCountChange?.(this.mobs.length);
    }
  }

  async spawnWildField(
    world: FootholdWorld,
    manifest: AssetManifest | null,
    mapId: number,
    targetCount = 10,
  ): Promise<void> {
    if (this.wildSpawning) return;
    this.wildSpawning = true;
    const version = this.spawnVersion;
    try {
      this.ensureCombatTextures();
      const mobList = manifest?.mobs ?? [];
      if (mobList.length === 0) return;

      const allowedIds = WILD_MAP_POOLS[mapId];
      const pool = allowedIds?.length
        ? mobList.filter((m) => allowedIds.includes(m.id))
        : mobList.filter((m) => m.id !== 6130101);
      const effectivePool = pool.length > 0 ? pool : mobList;

      const needed = Math.max(0, Math.min(20, targetCount) - this.mobs.length);
      if (needed <= 0) return;

      const spots = world.sampleFlatSpots(needed);
      for (const spot of spots) {
        if (version !== this.spawnVersion || this.mobs.length >= 24) break;
        const entry = effectivePool[Math.floor(Math.random() * effectivePool.length)];
        await this.spawnSingleMob(world, entry, spot.x, spot.y, spot.fh.id, false, version);
      }

      if (version === this.spawnVersion) {
        this.onCountChange?.(this.mobs.length);
      }
    } finally {
      this.wildSpawning = false;
    }
  }

  private async spawnSingleMob(
    world: FootholdWorld,
    entry: ManifestMobEntry | undefined,
    x: number,
    y: number,
    footholdId: number | null,
    isBoss: boolean,
    version: number,
  ): Promise<void> {
    if (version !== this.spawnVersion) return;
    const maxHp = isBoss ? 12000 : 1200;
    const name = entry?.zhName || entry?.name || (isBoss ? '蘑菇王' : '绿水灵');

    // Load all 4 authentic GIF animations (stand, move, hit1, die1) in parallel
    const animSources: Partial<Record<MobAnimState, GifSource | null>> = {};
    if (entry) {
      const meta = await assetLoader.loadMobMeta(entry.id);
      if (version !== this.spawnVersion) return;
      if (meta) {
        const states: MobAnimState[] = ['stand', 'move', 'hit1', 'die1'];
        const loaded = await Promise.all(
          states.map((st) => {
            const rel = meta.data.animations?.[st];
            return rel ? assetLoader.loadGif(resolveRelativeToJson(meta.basePath, rel)) : Promise.resolve(null);
          }),
        );
        if (version !== this.spawnVersion) return;
        states.forEach((st, idx) => {
          animSources[st] = loaded[idx];
        });
      }
    }

    const root = new Container();
    const visualHolder = new Container();
    const hpBar = new Graphics();

    const initialMoveDir: -1 | 0 | 1 = Math.random() < 0.5 ? -1 : 1;
    const hasAnyGif = Object.values(animSources).some(Boolean);
    if (!hasAnyGif) {
      const g = new Graphics();
      const radius = isBoss ? 30 : 16;
      g.ellipse(0, -radius * 0.85, radius, radius * 0.85)
        .fill(isBoss ? 0xf59e0b : 0x52d669)
        .stroke({ color: 0x1e3a2b, width: 2 });
      g.circle(-radius * 0.3, -radius * 0.95, 2.5).fill(0x111111);
      g.circle(radius * 0.3, -radius * 0.95, 2.5).fill(0x111111);
      visualHolder.addChild(g);
    }

    const nameLabel = new Text({
      text: name,
      style: new TextStyle({
        fontSize: 11,
        fontWeight: '600',
        fill: isBoss ? '#fde047' : '#ffffff',
        stroke: { color: '#000000', width: 3 },
      }),
    });
    nameLabel.anchor.set(0.5, 0);
    nameLabel.y = 4;

    root.addChild(visualHolder, hpBar, nameLabel);
    const px = world.worldToPixel(x, y);
    root.x = Math.round(px.x);
    root.y = Math.round(px.y);
    this.mobLayer.addChild(root);

    const mob: ActiveMob = {
      id: entry?.id ?? 210100,
      name,
      isBoss,
      hp: maxHp,
      maxHp,
      body: {
        x,
        y,
        vx: 0,
        vy: 0,
        facing: Math.random() < 0.5 ? -1 : 1,
        onGround: footholdId !== null,
        footholdId,
        onLadder: null,
        dropThroughUntil: 0,
        airJumpsUsed: 0,
      },
      root,
      visualHolder,
      hpBar,
      animSources,
      activeAnim: 'fallback',
      activeGif: null,
      moveDir: initialMoveDir,
      aiTimerMs: 1200 + Math.random() * 2000,
      hitAnimMs: 0,
      hitFlashMs: 0,
      dyingMs: 0,
      dyingTotalMs: 0,
    };

    if (hasAnyGif) {
      this.setMobAnim(mob, 'move');
    }

    this.mobs.push(mob);
  }

  /**
   * Hit mobs inside an attack box around (originX, originY).
   */
  damageArea(
    world: FootholdWorld,
    originX: number,
    originY: number,
    rangeX: number,
    rangeY: number,
    baseDamage: number,
    hits = 1,
    hitSparkKey?: string,
  ): number {
    this.ensureCombatTextures();
    let hitCount = 0;
    let firstMobHitKey: string | null = null;
    for (const mob of this.mobs) {
      if (mob.dyingMs > 0) continue;
      const dx = mob.body.x - originX;
      const dy = mob.body.y - originY;
      if (Math.abs(dx) <= rangeX && Math.abs(dy) <= rangeY) {
        hitCount++;
        const knockDir = dx >= 0 ? 1 : -1;
        mob.body.vx = knockDir * (mob.isBoss ? 70 : 150);
        mob.body.vy = -120;
        mob.body.onGround = false;
        mob.body.footholdId = null;
        mob.hitFlashMs = 160;
        mob.hitAnimMs = 280;

        const sparkPx = world.worldToPixel(mob.body.x, mob.body.y - 26);
        this.spawnHitSpark(sparkPx.x, sparkPx.y, hitSparkKey);

        const basePx = world.worldToPixel(mob.body.x, mob.body.y - 44);
        for (let h = 0; h < hits; h++) {
          const isCrit = Math.random() < 0.35;
          const dmg = Math.round(baseDamage * (0.85 + Math.random() * 0.35) * (isCrit ? 1.55 : 1));
          mob.hp = Math.max(0, mob.hp - dmg);
          const popX = basePx.x + (Math.random() - 0.5) * 16;
          const popY = basePx.y - h * 24;
          if (h === 0) {
            this.spawnDamageNumber(popX, popY, dmg, isCrit);
          } else {
            this.pendingDamages.push({
              delayMs: h * 85,
              px: popX,
              py: popY,
              amount: dmg,
              isCrit,
            });
          }
        }

        if (mob.hp <= 0) {
          const dieDur = Math.max(
            420,
            Math.min(1600, mob.animSources.die1?.duration || 600),
          );
          mob.dyingMs = dieDur;
          mob.dyingTotalMs = dieDur;
          mob.hpBar.clear();
          this.setMobAnim(mob, 'die1');
          const dieSfx = `mob_${mob.id}_die`;
          if (audioManager.hasSfx(dieSfx)) {
            audioManager.playSfx(dieSfx);
          }
          this.spawnDrops(world, mob.id, mob.body.x, mob.body.y - 16, mob.isBoss ? 8 : 3);
        } else {
          this.setMobAnim(mob, 'hit1');
          if (!firstMobHitKey) {
            const hitSfx = `mob_${mob.id}_hit`;
            firstMobHitKey = audioManager.hasSfx(hitSfx) ? hitSfx : 'hit_mob';
          }
        }
      }
    }

    if (hitCount > 0) {
      audioManager.playSfx(firstMobHitKey ?? 'hit_mob');
    }
    return hitCount;
  }

  private spawnHitSpark(px: number, py: number, hitSparkKey?: string): void {
    const skillFrames = hitSparkKey
      ? assetLoader.getSkillEffects()?.animations?.[hitSparkKey]
      : undefined;
    const sparks = assetLoader.getBasicEffects()?.hitSparks;
    const frames = skillFrames?.length ? skillFrames : (sparks?.sword1 ?? sparks?.mace1);
    if (!frames || frames.length === 0) return;

    const textures: Texture[] = [];
    const delays: number[] = [];
    const origins: { x: number; y: number }[] = [];
    for (const f of frames) {
      const tex = this.texCache.get(f.file);
      if (!tex || tex.destroyed) return;
      textures.push(tex);
      delays.push(f.delay ?? 75);
      origins.push(f.origin ?? { x: Math.round(tex.width / 2), y: Math.round(tex.height / 2) });
    }

    const sp = new Sprite(textures[0]);
    sp.x = Math.round(px - origins[0].x);
    sp.y = Math.round(py - origins[0].y);
    this.damageLayer.addChild(sp);

    this.hitSparks.push({
      sprite: sp,
      textures,
      delays,
      origins,
      anchorX: px,
      anchorY: py,
      frameIdx: 0,
      elapsedMs: 0,
    });
  }

  private spawnDamageNumber(px: number, py: number, amount: number, isCrit: boolean): void {
    const node = createDamagePopupNode(amount, isCrit, this.texCache);
    node.x = Math.round(px);
    node.y = Math.round(py);
    const startScale = isCrit ? 1.28 : 1.16;
    node.scale.set(startScale);
    this.damageLayer.addChild(node);

    this.damages.push({
      node,
      vy: -54,
      ageMs: 0,
      lifetimeMs: 780,
      startScale,
    });
  }

  private spawnDrops(
    world: FootholdWorld,
    mobId: number,
    wx: number,
    wy: number,
    count: number,
  ): void {
    audioManager.playSfx('drop_item');
    const combat = assetLoader.getCombatItems();
    const isBoss = mobId === 6130101;
    const mobDropId = MOB_CLASSIC_DROPS[mobId] ?? 4000019;

    for (let i = 0; i < count; i++) {
      const roll = Math.random();
      const kind: 'meso' | 'maple' | 'etc' =
        roll < 0.22 ? 'maple' : roll < 0.56 ? 'etc' : 'meso';

      let sprite: Sprite | Graphics | null = null;
      let spinFrames: Texture[] | undefined;

      if (kind === 'meso' && combat?.mesos?.length) {
        const tierIdx = isBoss
          ? Math.min(combat.mesos.length - 1, 2 + (Math.random() < 0.5 ? 1 : 0))
          : Math.min(combat.mesos.length - 1, Math.random() < 0.25 ? 1 : 0);
        const tier = combat.mesos[tierIdx] ?? combat.mesos[0];
        const loaded = tier
          .map((f) => this.texCache.get(f.file))
          .filter((t): t is Texture => Boolean(t && !t.destroyed));
        if (loaded.length > 0) {
          const sp = new Sprite(loaded[0]);
          sp.anchor.set(0.5, 1);
          sprite = sp;
          spinFrames = loaded;
        }
      } else if (kind === 'etc' || kind === 'maple') {
        const dropId = kind === 'maple' ? '4001126' : String(mobDropId);
        const dropEntry = combat?.drops?.[dropId];
        const tex = dropEntry ? this.texCache.get(dropEntry.file) : undefined;
        if (tex && !tex.destroyed) {
          const sp = new Sprite(tex);
          sp.anchor.set(0.5, 1);
          sprite = sp;
        }
      }

      if (!sprite) {
        const g = new Graphics();
        if (kind === 'meso') {
          g.circle(0, -6, 6).fill(0xfacc15).stroke({ color: 0x92400e, width: 1.5 });
        } else {
          g.poly([0, -14, 5, -7, 9, -9, 5, -2, 0, 0, -5, -2, -9, -9, -5, -7])
            .fill(0xf97316)
            .stroke({ color: 0x7c2d12, width: 1.2 });
        }
        sprite = g;
      }

      const dx = (i - (count - 1) / 2) * 20 + (Math.random() - 0.5) * 10;
      const px = world.worldToPixel(wx + dx, wy);
      sprite.x = px.x;
      sprite.y = px.y;
      this.dropLayer.addChild(sprite);

      this.drops.push({
        x: wx + dx,
        y: wy,
        vy: -220 - Math.random() * 80,
        kind,
        sprite,
        spinFrames,
        spinFrameIdx: 0,
        spinElapsedMs: 0,
        spinDelayMs: 110,
        ageMs: 0,
        pickedByPlayer: false,
      });
    }
  }

  tryPickup(playerX: number, playerY: number): number {
    let picked = 0;
    for (const drop of this.drops) {
      if (drop.pickedByPlayer) continue;
      if (Math.hypot(drop.x - playerX, drop.y - playerY) < 68) {
        drop.pickedByPlayer = true;
        picked++;
      }
    }
    if (picked > 0) {
      audioManager.playSfx('pick_up');
    }
    return picked;
  }

  update(
    world: FootholdWorld,
    playerX: number,
    playerY: number,
    deltaMs: number,
    nowMs: number,
  ): void {
    const dt = deltaMs / 1000;

    // Update mobs
    let removedAny = false;
    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const mob = this.mobs[i];

      if (mob.dyingMs > 0) {
        mob.dyingMs -= deltaMs;
        const fadeWindow = Math.max(120, mob.dyingTotalMs * 0.35);
        mob.root.alpha = mob.dyingMs < fadeWindow ? Math.max(0, mob.dyingMs / fadeWindow) : 1;
        if (mob.dyingMs <= 0) {
          this.destroyMobRoot(mob);
          this.mobs.splice(i, 1);
          removedAny = true;
        }
        continue;
      }

      if (mob.hitFlashMs > 0) {
        mob.hitFlashMs -= deltaMs;
        mob.visualHolder.alpha = mob.hitFlashMs > 0 ? 0.65 : 1;
      }
      if (mob.hitAnimMs > 0) {
        mob.hitAnimMs = Math.max(0, mob.hitAnimMs - deltaMs);
      }

      mob.aiTimerMs -= deltaMs;
      let jump = false;
      if (mob.aiTimerMs <= 0) {
        const r = Math.random();
        mob.moveDir = r < 0.25 ? 0 : r < 0.62 ? -1 : 1;
        mob.aiTimerMs = 1400 + Math.random() * 2200;
        if (Math.random() < 0.28) jump = true;
      }

      world.stepBody(
        mob.body,
        {
          left: mob.moveDir === -1,
          right: mob.moveDir === 1,
          up: false,
          down: false,
          jumpJustPressed: jump,
          canDoubleJump: false,
        },
        dt * 0.55,
        nowMs,
      );

      if (mob.hitAnimMs > 0) {
        this.setMobAnim(mob, 'hit1');
      } else if (mob.moveDir !== 0 || Math.abs(mob.body.vx) > 4) {
        this.setMobAnim(mob, 'move');
      } else {
        this.setMobAnim(mob, 'stand');
      }

      mob.visualHolder.scale.x = mob.body.facing === -1 ? 1 : -1;
      const px = world.worldToPixel(mob.body.x, mob.body.y);
      mob.root.x = Math.round(px.x);
      mob.root.y = Math.round(px.y);

      // Update miniature HP bar when damaged
      mob.hpBar.clear();
      if (mob.hp < mob.maxHp) {
        const barW = mob.isBoss ? 72 : 42;
        const ratio = mob.hp / mob.maxHp;
        mob.hpBar.rect(-barW / 2, -62, barW, 5).fill(0x111827);
        mob.hpBar.rect(-barW / 2 + 1, -61, (barW - 2) * ratio, 3).fill(0xef4444);
      }
    }

    if (removedAny) {
      this.onCountChange?.(this.mobs.length);
    }

    // Update ground drops
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const drop = this.drops[i];
      drop.ageMs += deltaMs;

      if (drop.spinFrames && drop.spinFrames.length > 1 && drop.sprite instanceof Sprite) {
        drop.spinElapsedMs = (drop.spinElapsedMs ?? 0) + deltaMs;
        const delay = drop.spinDelayMs ?? 110;
        if (drop.spinElapsedMs >= delay) {
          drop.spinElapsedMs -= delay;
          drop.spinFrameIdx = ((drop.spinFrameIdx ?? 0) + 1) % drop.spinFrames.length;
          drop.sprite.texture = drop.spinFrames[drop.spinFrameIdx];
        }
      }

      if (drop.pickedByPlayer) {
        drop.x += (playerX - drop.x) * Math.min(1, dt * 14);
        drop.y += (playerY - 26 - drop.y) * Math.min(1, dt * 14);
        drop.sprite.alpha = Math.max(0, drop.sprite.alpha - dt * 4);
        if (Math.hypot(drop.x - playerX, drop.y - (playerY - 26)) < 14 || drop.sprite.alpha <= 0.05) {
          this.destroyNode(drop.sprite);
          this.drops.splice(i, 1);
          continue;
        }
      } else {
        drop.vy = Math.min(540, drop.vy + 980 * dt);
        const nextY = drop.y + drop.vy * dt;
        const fh = world.findFootholdBelow(drop.x, drop.y - 6);
        if (fh && drop.vy > 0 && nextY >= fh.y) {
          drop.y = fh.y;
          drop.vy = 0;
        } else {
          drop.y = nextY;
        }
        // Bobbing shine
        if (drop.ageMs > 30000) {
          this.destroyNode(drop.sprite);
          this.drops.splice(i, 1);
          continue;
        }
      }

      const px = world.worldToPixel(drop.x, drop.y);
      drop.sprite.x = px.x;
      drop.sprite.y = px.y + (drop.vy === 0 ? Math.sin(drop.ageMs / 240) * 2.5 : 0);
    }

    // Update hit spark animations
    for (let i = this.hitSparks.length - 1; i >= 0; i--) {
      const hs = this.hitSparks[i];
      hs.elapsedMs += deltaMs;
      const delay = hs.delays[hs.frameIdx] ?? 75;
      if (hs.elapsedMs >= delay) {
        hs.elapsedMs -= delay;
        hs.frameIdx++;
        if (hs.frameIdx >= hs.textures.length) {
          this.destroyNode(hs.sprite);
          this.hitSparks.splice(i, 1);
          continue;
        }
        hs.sprite.texture = hs.textures[hs.frameIdx];
        hs.sprite.x = Math.round(hs.anchorX - hs.origins[hs.frameIdx].x);
        hs.sprite.y = Math.round(hs.anchorY - hs.origins[hs.frameIdx].y);
      }
    }

    // Flush staggered multi-hit damage popups
    for (let i = this.pendingDamages.length - 1; i >= 0; i--) {
      const pd = this.pendingDamages[i];
      pd.delayMs -= deltaMs;
      if (pd.delayMs <= 0) {
        this.spawnDamageNumber(pd.px, pd.py, pd.amount, pd.isCrit);
        this.pendingDamages.splice(i, 1);
      }
    }

    // Update floating damage popups (elastic pop-in + smooth float fade)
    for (let i = this.damages.length - 1; i >= 0; i--) {
      const d = this.damages[i];
      d.ageMs += deltaMs;
      d.node.y += d.vy * dt;
      const popT = Math.min(1, d.ageMs / 130);
      const scale = d.startScale + (1 - d.startScale) * popT;
      d.node.scale.set(scale);
      d.node.alpha = Math.max(0, 1 - d.ageMs / d.lifetimeMs);
      if (d.ageMs >= d.lifetimeMs) {
        this.destroyNode(d.node);
        this.damages.splice(i, 1);
      }
    }
  }

  clear(): void {
    this.spawnVersion++;
    for (const m of this.mobs) this.destroyMobRoot(m);
    for (const d of this.drops) this.destroyNode(d.sprite);
    for (const dmg of this.damages) this.destroyNode(dmg.node);
    for (const hs of this.hitSparks) this.destroyNode(hs.sprite);
    this.mobs = [];
    this.drops = [];
    this.damages = [];
    this.pendingDamages = [];
    this.hitSparks = [];
    this.onCountChange?.(0);
  }

  destroy(): void {
    this.clear();
    this.layer.destroy({ children: true });
  }
}
