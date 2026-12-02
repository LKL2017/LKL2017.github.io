import { Container, Sprite, Texture } from 'pixi.js';
import type { EffectSpriteFrame, PetMetaData } from '../types/assets';
import { assetLoader } from './AssetLoader';
import type { FootholdWorld, PhysicsBody } from './FootholdPhysics';

type PetAnimAction = 'stand0' | 'move' | 'jump' | 'hang';

/**
 * Classic 079 following pet system:
 * Follows the player along footholds, hangs alongside on ladders/ropes,
 * hops across ledges, and automatically picks up nearby mesos/drops.
 */
export class PetFollowerSystem {
  readonly layer = new Container();

  private activePetId: number | undefined = undefined;
  private meta: PetMetaData | null = null;
  private textures = new Map<string, Texture>();
  private loadVersion = 0;

  private sprite: Sprite | null = null;
  private action: PetAnimAction = 'stand0';
  private frameIdx = 0;
  private elapsedMs = 0;

  private x = 0;
  private y = 0;
  private vx = 0;
  private vy = 0;
  private facing: -1 | 1 = -1;
  private onGround = false;
  private pickupCooldownMs = 0;

  async setPet(petId: number | undefined): Promise<void> {
    if (this.activePetId === petId && (petId === undefined || this.meta)) return;
    this.activePetId = petId;
    const token = ++this.loadVersion;

    if (!petId) {
      this.meta = null;
      this.clearSprite();
      return;
    }

    const res = await assetLoader.loadPetMeta(petId);
    if (token !== this.loadVersion) return;
    if (!res?.data) {
      this.meta = null;
      this.clearSprite();
      return;
    }

    const files = new Set<string>();
    for (const frames of Object.values(res.data.actions ?? {})) {
      for (const f of frames ?? []) {
        if (f?.file) files.add(f.file);
      }
    }
    const loaded = await Promise.all(
      Array.from(files).map(async (f) => ({ f, tex: await assetLoader.loadTexture(f) })),
    );
    if (token !== this.loadVersion) return;

    this.textures.clear();
    for (const { f, tex } of loaded) {
      if (tex && !tex.destroyed) {
        this.textures.set(f, tex);
      }
    }
    this.meta = res.data;
    this.action = 'stand0';
    this.frameIdx = 0;
    this.elapsedMs = 0;
    this.ensureSprite();
  }

  snapToPlayer(world: FootholdWorld, px: number, py: number, facing: -1 | 1): void {
    this.facing = facing;
    const tx = Math.max(world.bounds.minX + 24, Math.min(world.bounds.maxX - 24, px - facing * 42));
    const below = world.findFootholdBelow(tx, py - 24);
    this.x = tx;
    this.y = below ? below.y : py;
    this.vx = 0;
    this.vy = 0;
    this.onGround = below !== null;
  }

  private ensureSprite(): void {
    if (!this.sprite) {
      this.sprite = new Sprite(Texture.EMPTY);
      this.layer.addChild(this.sprite);
    }
  }

  private clearSprite(): void {
    if (this.sprite) {
      this.layer.removeChild(this.sprite);
      this.sprite.destroy({ texture: false, textureSource: false });
      this.sprite = null;
    }
  }

  private getFrames(action: PetAnimAction): EffectSpriteFrame[] {
    if (!this.meta?.actions) return [];
    const direct = this.meta.actions[action];
    if (direct?.length) return direct;
    return this.meta.actions.stand0 ?? this.meta.actions.move ?? [];
  }

  update(
    world: FootholdWorld,
    playerBody: PhysicsBody,
    deltaMs: number,
    onPickup?: (wx: number, wy: number) => void,
  ): void {
    if (!this.meta || !this.activePetId) return;
    this.ensureSprite();
    if (!this.sprite) return;

    const dt = Math.min(0.05, deltaMs / 1000);
    const targetX = Math.max(
      world.bounds.minX + 24,
      Math.min(world.bounds.maxX - 24, playerBody.x - playerBody.facing * 44),
    );
    const distToTarget = Math.hypot(targetX - this.x, playerBody.y - this.y);

    let desiredAction: PetAnimAction = 'stand0';
    if (playerBody.onLadder) {
      const followBlend = 1 - Math.exp(-14 * dt);
      this.x += (playerBody.x - this.x) * followBlend;
      this.y += (playerBody.y + 12 - this.y) * followBlend;
      this.vx = 0;
      this.vy = 0;
      this.onGround = false;
      this.facing = playerBody.facing;
      desiredAction = 'hang';
    } else if (distToTarget > 280) {
      this.snapToPlayer(world, playerBody.x, playerBody.y, playerBody.facing);
      desiredAction = 'jump';
    } else {
      const dx = targetX - this.x;
      if (Math.abs(dx) > 12) {
        this.facing = dx < 0 ? -1 : 1;
        const speed = Math.abs(dx) > 95 ? 210 : 148;
        this.vx = Math.sign(dx) * speed;
        desiredAction = 'move';
      } else {
        this.vx = 0;
        if (Math.abs(dx) <= 4) {
          this.facing = playerBody.facing;
        }
      }

      if (this.onGround && playerBody.y < this.y - 36 && Math.abs(dx) < 130) {
        this.vy = -460;
        this.onGround = false;
      }

      this.x = Math.max(world.bounds.minX + 24, Math.min(world.bounds.maxX - 24, this.x + this.vx * dt));
      if (!this.onGround) {
        this.vy = Math.min(640, this.vy + 1320 * dt);
        const prevY = this.y;
        const nextY = this.y + this.vy * dt;
        const land = this.vy >= 0 ? world.findFootholdBelow(this.x, prevY - 4) : null;
        if (land && nextY >= land.y - 1 && land.y <= prevY + 26) {
          this.y = land.y;
          this.vy = 0;
          this.onGround = true;
        } else {
          this.y = nextY;
          desiredAction = 'jump';
        }
      } else {
        const ground = world.findFootholdBelow(this.x, this.y - 10);
        if (ground && Math.abs(ground.y - this.y) <= 18) {
          this.y = ground.y;
        } else {
          this.onGround = false;
          desiredAction = 'jump';
        }
      }
    }

    if (this.action !== desiredAction) {
      this.action = desiredAction;
      this.frameIdx = 0;
      this.elapsedMs = 0;
    }

    const frames = this.getFrames(this.action);
    if (frames.length === 0) {
      this.sprite.visible = false;
      return;
    }
    this.sprite.visible = true;

    if (frames.length > 1) {
      const curDelay = frames[this.frameIdx % frames.length]?.delay ?? 160;
      this.elapsedMs += deltaMs;
      if (this.elapsedMs >= curDelay) {
        this.elapsedMs -= curDelay;
        this.frameIdx = (this.frameIdx + 1) % frames.length;
      }
    }

    const frame = frames[this.frameIdx % frames.length];
    const tex = this.textures.get(frame.file);
    if (tex && !tex.destroyed) {
      this.sprite.texture = tex;
      const sx = this.facing === -1 ? 1 : -1;
      const ox = frame.origin?.x ?? Math.round(tex.width / 2);
      const oy = frame.origin?.y ?? tex.height;
      const px = world.worldToPixel(this.x, this.y);
      this.sprite.scale.x = sx;
      this.sprite.x = Math.round(px.x - ox * sx);
      this.sprite.y = Math.round(px.y - oy);
    }

    if (onPickup) {
      this.pickupCooldownMs -= deltaMs;
      if (this.pickupCooldownMs <= 0) {
        this.pickupCooldownMs = 120;
        onPickup(this.x, this.y);
      }
    }
  }

  destroy(): void {
    this.loadVersion++;
    this.clearSprite();
    this.layer.destroy({ children: true, texture: false, textureSource: false });
  }
}
