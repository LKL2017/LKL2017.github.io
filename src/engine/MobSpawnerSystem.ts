import 'pixi.js/gif';
import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import { GifSprite } from 'pixi.js/gif';
import type { AssetManifest, ManifestMobEntry } from '../types/assets';
import { assetLoader, resolveRelativeToJson } from './AssetLoader';
import { audioManager } from './AudioManager';
import type { FootholdWorld, PhysicsBody } from './FootholdPhysics';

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
  moveDir: -1 | 0 | 1;
  aiTimerMs: number;
  hitFlashMs: number;
  dyingMs: number;
}

interface GroundDrop {
  x: number;
  y: number;
  vy: number;
  kind: 'meso' | 'maple';
  sprite: Graphics;
  ageMs: number;
  pickedByPlayer: boolean;
}

interface FloatingDamage {
  text: Text;
  vy: number;
  ageMs: number;
  lifetimeMs: number;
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
  private spawnVersion = 0;
  private onCountChange?: (count: number) => void;

  constructor(onCountChange?: (count: number) => void) {
    this.onCountChange = onCountChange;
    this.layer.addChild(this.mobLayer, this.dropLayer, this.damageLayer);
  }

  private destroyMobRoot(mob: ActiveMob): void {
    for (const child of [...mob.visualHolder.children]) {
      if (child instanceof GifSprite) {
        mob.visualHolder.removeChild(child);
        child.destroy(false);
      }
    }
    mob.root.destroy({ children: true });
  }

  async spawnPack(
    world: FootholdWorld,
    manifest: AssetManifest | null,
    centerX: number,
    centerY: number,
    bossOnly = false,
  ): Promise<void> {
    const version = this.spawnVersion;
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

    // Load animated GIF if available, otherwise draw a cute slime/mushroom fallback
    let gifSource = null;
    if (entry) {
      const meta = await assetLoader.loadMobMeta(entry.id);
      if (version !== this.spawnVersion) return;
      const animRel = meta?.data.animations?.move ?? meta?.data.animations?.stand;
      if (meta && animRel) {
        gifSource = await assetLoader.loadGif(resolveRelativeToJson(meta.basePath, animRel));
        if (version !== this.spawnVersion) return;
      }
    }

    const root = new Container();
    const visualHolder = new Container();
    const hpBar = new Graphics();

    if (gifSource) {
      const gif = new GifSprite({ source: gifSource, autoPlay: true, loop: true });
      gif.anchor.set(0.5, 1);
      visualHolder.addChild(gif);
    } else {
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

    this.mobs.push({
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
      moveDir: Math.random() < 0.5 ? -1 : 1,
      aiTimerMs: 1200 + Math.random() * 2000,
      hitFlashMs: 0,
      dyingMs: 0,
    });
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
  ): number {
    let hitCount = 0;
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

        for (let h = 0; h < hits; h++) {
          const isCrit = Math.random() < 0.35;
          const dmg = Math.round(baseDamage * (0.85 + Math.random() * 0.35) * (isCrit ? 1.55 : 1));
          mob.hp = Math.max(0, mob.hp - dmg);
          const px = world.worldToPixel(mob.body.x, mob.body.y - 42 - h * 22);
          this.spawnDamageNumber(px.x + (Math.random() - 0.5) * 16, px.y, dmg, isCrit);
        }

        if (mob.hp <= 0) {
          mob.dyingMs = 360;
          this.spawnDrops(world, mob.body.x, mob.body.y - 16, mob.isBoss ? 8 : 3);
        }
      }
    }

    if (hitCount > 0) {
      audioManager.playSfx('hit_mob');
    }
    return hitCount;
  }

  private spawnDamageNumber(px: number, py: number, amount: number, isCrit: boolean): void {
    const label = new Text({
      text: isCrit ? `★${amount}` : `${amount}`,
      style: new TextStyle({
        fontFamily: 'Impact, "Arial Black", system-ui, sans-serif',
        fontSize: isCrit ? 24 : 19,
        fontWeight: '900',
        fill: isCrit ? '#ff4d2e' : '#ff9f1c',
        stroke: { color: '#3b1500', width: 4 },
      }),
    });
    label.anchor.set(0.5);
    label.x = px;
    label.y = py;
    this.damageLayer.addChild(label);

    this.damages.push({
      text: label,
      vy: -54,
      ageMs: 0,
      lifetimeMs: 780,
    });
  }

  private spawnDrops(world: FootholdWorld, wx: number, wy: number, count: number): void {
    audioManager.playSfx('drop_item');
    for (let i = 0; i < count; i++) {
      const kind: 'meso' | 'maple' = Math.random() < 0.32 ? 'maple' : 'meso';
      const g = new Graphics();
      if (kind === 'meso') {
        g.circle(0, -6, 6).fill(0xfacc15).stroke({ color: 0x92400e, width: 1.5 });
      } else {
        g.poly([0, -14, 5, -7, 9, -9, 5, -2, 0, 0, -5, -2, -9, -9, -5, -7])
          .fill(0xf97316)
          .stroke({ color: 0x7c2d12, width: 1.2 });
      }
      const dx = (i - (count - 1) / 2) * 20 + (Math.random() - 0.5) * 10;
      const px = world.worldToPixel(wx + dx, wy);
      g.x = px.x;
      g.y = px.y;
      this.dropLayer.addChild(g);

      this.drops.push({
        x: wx + dx,
        y: wy,
        vy: -220 - Math.random() * 80,
        kind,
        sprite: g,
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
        mob.root.alpha = Math.max(0, mob.dyingMs / 360);
        mob.root.y -= 18 * dt;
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

      if (drop.pickedByPlayer) {
        drop.x += (playerX - drop.x) * Math.min(1, dt * 14);
        drop.y += (playerY - 26 - drop.y) * Math.min(1, dt * 14);
        drop.sprite.alpha = Math.max(0, drop.sprite.alpha - dt * 4);
        if (Math.hypot(drop.x - playerX, drop.y - (playerY - 26)) < 14 || drop.sprite.alpha <= 0.05) {
          drop.sprite.destroy();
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
        // Bobbing maple shine
        if (drop.ageMs > 30000) {
          drop.sprite.destroy();
          this.drops.splice(i, 1);
          continue;
        }
      }

      const px = world.worldToPixel(drop.x, drop.y);
      drop.sprite.x = px.x;
      drop.sprite.y = px.y + (drop.vy === 0 ? Math.sin(drop.ageMs / 240) * 2.5 : 0);
    }

    // Update floating damage popups
    for (let i = this.damages.length - 1; i >= 0; i--) {
      const d = this.damages[i];
      d.ageMs += deltaMs;
      d.text.y += d.vy * dt;
      d.text.alpha = Math.max(0, 1 - d.ageMs / d.lifetimeMs);
      if (d.ageMs >= d.lifetimeMs) {
        d.text.destroy();
        this.damages.splice(i, 1);
      }
    }
  }

  clear(): void {
    this.spawnVersion++;
    for (const m of this.mobs) this.destroyMobRoot(m);
    for (const d of this.drops) d.sprite.destroy();
    for (const dmg of this.damages) dmg.text.destroy();
    this.mobs = [];
    this.drops = [];
    this.damages = [];
    this.onCountChange?.(0);
  }

  destroy(): void {
    this.clear();
    this.layer.destroy({ children: true });
  }
}
