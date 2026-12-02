import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { Vec2 } from '../types/assets';
import type { JobId } from '../types/game';
import { assetLoader } from './AssetLoader';
import type { BasicProjectileKind } from './WeaponFramework';

interface Particle {
  g: Container;
  vx: number;
  vy: number;
  ageMs: number;
  lifeMs: number;
  spin: number;
  scaleSpeed: number;
  frames?: Texture[];
  frameIdx?: number;
  frameElapsedMs?: number;
  frameDelayMs?: number;
}

interface CachedSkillFrame {
  tex: Texture;
  origin: Vec2;
  delay: number;
}

interface FrameAnimInstance {
  sprite: Sprite;
  textures: Texture[];
  delays: number[];
  origins: Vec2[];
  anchorX: number;
  anchorY: number;
  facing: -1 | 1;
  frameIdx: number;
  elapsedMs: number;
}

const JOB_SKILL_KEYS: Record<JobId, string[]> = {
  thief: ['flashJump', 'thief_effect', 'thief_hit'],
  magician: ['teleport', 'magician_effect', 'magician_hit'],
  bowman: ['bowman_effect', 'bowman_ball', 'bowman_hit'],
  warrior: ['warrior_effect', 'warrior_hit'],
  beginner: ['beginner_ball', 'beginner_hit'],
};

/**
 * Lightweight, high-nostalgia visual effects for the 5 classic 079 jobs
 * (Flash Jump trail, Teleport burst, Ice Burst, Shuriken fan, Arrow rain, Dragon Roar).
 */
export class SkillEffectSystem {
  readonly layer = new Container();
  private particles: Particle[] = [];
  private frameAnims: FrameAnimInstance[] = [];
  private projTexCache = new Map<string, Texture[]>();
  private skillTexCache = new Map<string, CachedSkillFrame[]>();
  private projWarmStarted = false;
  private warmedSkillKeys = new Set<string>();
  private screenShakeMs = 0;

  constructor() {
    this.prewarmCombatProjectiles();
  }

  private prewarmSkillKey(key: string): void {
    if (this.warmedSkillKeys.has(key)) return;
    const atlas = assetLoader.getSkillEffects();
    const frames = atlas?.animations?.[key];
    if (!frames || frames.length === 0) return;
    this.warmedSkillKeys.add(key);

    void Promise.all(frames.map((f) => assetLoader.loadTexture(f.file))).then((loaded) => {
      const valid: CachedSkillFrame[] = [];
      frames.forEach((f, idx) => {
        const tex = loaded[idx];
        if (tex && !tex.destroyed) {
          valid.push({
            tex,
            origin: f.origin ?? { x: Math.round(tex.width / 2), y: Math.round(tex.height / 2) },
            delay: f.delay ?? 75,
          });
        }
      });
      if (valid.length > 0) {
        this.skillTexCache.set(key, valid);
      }
    });
  }

  prewarmSkillEffects(job?: JobId): void {
    const atlas = assetLoader.getSkillEffects();
    if (!atlas?.animations) return;
    const keys = job ? JOB_SKILL_KEYS[job] : Object.keys(atlas.animations);
    for (const key of keys) {
      this.prewarmSkillKey(key);
    }
  }

  private spawnSkillAnim(key: string, px: number, py: number, facing: -1 | 1 = -1): boolean {
    this.prewarmSkillKey(key);
    const cached = this.skillTexCache.get(key);
    if (!cached || cached.length === 0) return false;
    const valid = cached.filter((c) => !c.tex.destroyed);
    if (valid.length === 0) return false;

    const first = valid[0];
    const sx = facing === 1 ? -1 : 1;
    const sp = new Sprite(first.tex);
    sp.scale.x = sx;
    sp.x = Math.round(px - first.origin.x * sx);
    sp.y = Math.round(py - first.origin.y);
    this.layer.addChild(sp);

    this.frameAnims.push({
      sprite: sp,
      textures: valid.map((c) => c.tex),
      delays: valid.map((c) => c.delay),
      origins: valid.map((c) => c.origin),
      anchorX: px,
      anchorY: py,
      facing,
      frameIdx: 0,
      elapsedMs: 0,
    });
    return true;
  }

  prewarmCombatProjectiles(): void {
    if (this.projWarmStarted) return;
    const combat = assetLoader.getCombatItems();
    if (!combat?.projectiles) return;
    this.projWarmStarted = true;

    for (const [kind, frames] of Object.entries(combat.projectiles)) {
      if (!frames || frames.length === 0) continue;
      void Promise.all(frames.map((f) => assetLoader.loadTexture(f.file))).then((loaded) => {
        const valid = loaded.filter((t): t is Texture => Boolean(t && !t.destroyed));
        if (valid.length > 0) {
          this.projTexCache.set(kind, valid);
        }
      });
    }
  }

  getShakeOffset(): { x: number; y: number } {
    if (this.screenShakeMs <= 0) return { x: 0, y: 0 };
    const amp = Math.min(8, this.screenShakeMs / 35);
    return {
      x: (Math.random() - 0.5) * amp * 2,
      y: (Math.random() - 0.5) * amp * 2,
    };
  }

  spawnOutfitSparkle(px: number, py: number): void {
    for (let i = 0; i < 10; i++) {
      const angle = (Math.PI * 2 * i) / 10 + (Math.random() - 0.5) * 0.3;
      const g = new Graphics();
      const color = i % 2 === 0 ? 0xfef08a : 0xffffff;
      g.star(0, 0, 4, 4.5 + Math.random() * 2, 1.8).fill({ color, alpha: 0.92 });
      g.x = px + Math.cos(angle) * (8 + Math.random() * 14);
      g.y = py - 26 + Math.sin(angle) * (10 + Math.random() * 14);
      this.layer.addChild(g);
      this.particles.push({
        g,
        vx: Math.cos(angle) * 26,
        vy: -32 - Math.random() * 34,
        ageMs: 0,
        lifeMs: 260 + Math.random() * 60,
        spin: 6,
        scaleSpeed: -1.6,
      });
    }
  }

  spawnFlashJump(px: number, py: number, facing: -1 | 1): void {
    if (this.spawnSkillAnim('flashJump', px, py - 8, facing)) {
      return;
    }
    for (let i = 0; i < 8; i++) {
      const g = new Graphics();
      g.circle(0, 0, 5 + Math.random() * 5).fill({ color: 0x7dd3fc, alpha: 0.78 });
      g.x = px - facing * (6 + i * 4);
      g.y = py - 18 + (Math.random() - 0.5) * 20;
      this.layer.addChild(g);
      this.particles.push({
        g,
        vx: -facing * (60 + Math.random() * 90),
        vy: (Math.random() - 0.5) * 40,
        ageMs: 0,
        lifeMs: 320 + Math.random() * 140,
        spin: 0,
        scaleSpeed: -1.4,
      });
    }
  }

  spawnTeleport(px: number, py: number): void {
    if (this.spawnSkillAnim('teleport', px, py, -1)) {
      return;
    }
    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * 2 * i) / 12;
      const g = new Graphics();
      g.star(0, 0, 4, 7, 3).fill({ color: 0x67e8f9, alpha: 0.9 });
      g.x = px + Math.cos(angle) * 14;
      g.y = py - 28 + Math.sin(angle) * 22;
      this.layer.addChild(g);
      this.particles.push({
        g,
        vx: Math.cos(angle) * 55,
        vy: Math.sin(angle) * 55 - 20,
        ageMs: 0,
        lifeMs: 420,
        spin: 4,
        scaleSpeed: -1.2,
      });
    }
  }

  spawnBasicProjectile(
    kind: Exclude<BasicProjectileKind, null>,
    px: number,
    py: number,
    facing: -1 | 1,
  ): void {
    this.prewarmCombatProjectiles();
    const cachedFrames = this.projTexCache.get(kind);
    if (cachedFrames && cachedFrames.length > 0 && !cachedFrames[0].destroyed) {
      const sp = new Sprite(cachedFrames[0]);
      sp.anchor.set(0.5);
      // Native Maple projectile sprites face LEFT (-1); flip for RIGHT (+1)
      sp.scale.x = facing === 1 ? -1 : 1;
      sp.x = px + facing * 18;
      sp.y = py - 27;
      this.layer.addChild(sp);
      this.particles.push({
        g: sp,
        vx: facing * (kind === 'shuriken' ? 520 : 560),
        vy: 0,
        ageMs: 0,
        lifeMs: kind === 'shuriken' ? 420 : 440,
        spin: kind === 'shuriken' ? facing * 18 : 0,
        scaleSpeed: 0,
        frames: cachedFrames.length > 1 ? cachedFrames : undefined,
        frameIdx: 0,
        frameElapsedMs: 0,
        frameDelayMs: 65,
      });
      return;
    }

    if (kind === 'shuriken') {
      const g = new Graphics();
      g.star(0, 0, 4, 8, 2.6).fill(0xe2e8f0).stroke({ color: 0x334155, width: 1.4 });
      g.x = px + facing * 18;
      g.y = py - 26;
      this.layer.addChild(g);
      this.particles.push({
        g,
        vx: facing * 520,
        vy: 0,
        ageMs: 0,
        lifeMs: 420,
        spin: facing * 26,
        scaleSpeed: 0,
      });
      return;
    }

    // Classic MapleStory arrow / crossbow bolt
    const g = new Graphics();
    const shaftColor = kind === 'bolt' ? 0xfbbf24 : 0x86efac;
    const tipColor = kind === 'bolt' ? 0xfef08a : 0xe2e8f0;
    const tipX = facing * 13;
    const tailX = -facing * 12;
    g.moveTo(tailX, 0).lineTo(tipX, 0).stroke({ color: shaftColor, width: 2.5 });
    g.poly([tipX, 0, tipX - facing * 6, -3.5, tipX - facing * 6, 3.5]).fill(tipColor);
    g.moveTo(tailX, 0)
      .lineTo(tailX - facing * 4, -3)
      .moveTo(tailX, 0)
      .lineTo(tailX - facing * 4, 3)
      .stroke({ color: 0xf8fafc, width: 1.5 });
    g.x = px + facing * 18;
    g.y = py - 27;
    this.layer.addChild(g);
    this.particles.push({
      g,
      vx: facing * 560,
      vy: 0,
      ageMs: 0,
      lifeMs: 440,
      spin: 0,
      scaleSpeed: 0,
    });
  }

  spawnJobSkill(job: JobId, px: number, py: number, facing: -1 | 1): void {
    this.prewarmSkillEffects(job);
    this.prewarmCombatProjectiles();

    if (job === 'thief') {
      this.spawnSkillAnim('thief_effect', px, py, facing);
      const shurikenFrames = this.projTexCache.get('shuriken')?.filter((t) => !t.destroyed);
      for (let i = -2; i <= 2; i++) {
        if (shurikenFrames && shurikenFrames.length > 0) {
          const sp = new Sprite(shurikenFrames[0]);
          sp.anchor.set(0.5);
          sp.scale.x = facing === 1 ? -1 : 1;
          sp.x = px + facing * 14;
          sp.y = py - 28;
          this.layer.addChild(sp);
          this.particles.push({
            g: sp,
            vx: facing * 420,
            vy: i * 48,
            ageMs: 0,
            lifeMs: 480,
            spin: facing * 18,
            scaleSpeed: 0,
            frames: shurikenFrames.length > 1 ? shurikenFrames : undefined,
            frameIdx: 0,
            frameElapsedMs: 0,
            frameDelayMs: 65,
          });
        } else {
          const g = new Graphics();
          g.star(0, 0, 4, 9, 3).fill(0xc4b5fd).stroke({ color: 0x4c1d95, width: 1.5 });
          g.x = px + facing * 14;
          g.y = py - 28;
          this.layer.addChild(g);
          this.particles.push({
            g,
            vx: facing * 420,
            vy: i * 48,
            ageMs: 0,
            lifeMs: 480,
            spin: 18,
            scaleSpeed: 0,
          });
        }
      }
      return;
    }

    if (job === 'magician') {
      if (this.spawnSkillAnim('magician_effect', px, py, facing)) {
        return;
      }
      // Ice / Holy starburst ring fallback
      for (let i = 0; i < 18; i++) {
        const angle = (Math.PI * 2 * i) / 18;
        const g = new Graphics();
        g.star(0, 0, 6, 11, 4).fill(i % 2 === 0 ? 0x38bdf8 : 0xfef08a);
        g.x = px + Math.cos(angle) * 22;
        g.y = py - 30 + Math.sin(angle) * 22;
        this.layer.addChild(g);
        this.particles.push({
          g,
          vx: Math.cos(angle) * 190,
          vy: Math.sin(angle) * 150,
          ageMs: 0,
          lifeMs: 650,
          spin: 5,
          scaleSpeed: -0.6,
        });
      }
      return;
    }

    if (job === 'bowman') {
      this.spawnSkillAnim('bowman_effect', px, py, facing);
      const ballFrames = this.skillTexCache
        .get('bowman_ball')
        ?.map((f) => f.tex)
        .filter((t) => !t.destroyed);
      const arrowFrames =
        ballFrames && ballFrames.length > 0
          ? ballFrames
          : this.projTexCache.get('arrow')?.filter((t) => !t.destroyed);
      for (let i = 0; i < 5; i++) {
        if (arrowFrames && arrowFrames.length > 0) {
          const sp = new Sprite(arrowFrames[0]);
          sp.anchor.set(0.5);
          sp.scale.x = facing === 1 ? -1 : 1;
          sp.x = px + facing * (14 + i * 12);
          sp.y = py - 30 + (i - 2) * 6;
          this.layer.addChild(sp);
          this.particles.push({
            g: sp,
            vx: facing * (470 + i * 24),
            vy: (i - 2) * 10,
            ageMs: 0,
            lifeMs: 520,
            spin: 0,
            scaleSpeed: 0,
            frames: arrowFrames.length > 1 ? arrowFrames : undefined,
            frameIdx: 0,
            frameElapsedMs: 0,
            frameDelayMs: 65,
          });
        } else {
          const g = new Graphics();
          g.rect(-12, -2, 24, 4).fill(0x86efac).stroke({ color: 0x166534, width: 1 });
          g.x = px + facing * (12 + i * 10);
          g.y = py - 30 + (Math.random() - 0.5) * 18;
          this.layer.addChild(g);
          this.particles.push({
            g,
            vx: facing * (460 + i * 24),
            vy: -15 + (Math.random() - 0.5) * 30,
            ageMs: 0,
            lifeMs: 520,
            spin: 0,
            scaleSpeed: 0,
          });
        }
      }
      return;
    }

    if (job === 'warrior') {
      // Dragon Roar shockwave + screen shake!
      this.screenShakeMs = 420;
      if (this.spawnSkillAnim('warrior_effect', px, py, facing)) {
        return;
      }
      const ring = new Graphics();
      ring.circle(0, 0, 26).stroke({ color: 0xff6b35, width: 5, alpha: 0.9 });
      ring.x = px;
      ring.y = py - 24;
      this.layer.addChild(ring);
      this.particles.push({
        g: ring,
        vx: 0,
        vy: 0,
        ageMs: 0,
        lifeMs: 460,
        spin: 0,
        scaleSpeed: 9,
      });

      for (let i = 0; i < 14; i++) {
        const g = new Graphics();
        g.circle(0, 0, 6 + Math.random() * 5).fill(i % 2 === 0 ? 0xf97316 : 0xfde047);
        g.x = px + (Math.random() - 0.5) * 260;
        g.y = py - 6;
        this.layer.addChild(g);
        this.particles.push({
          g,
          vx: (Math.random() - 0.5) * 40,
          vy: -160 - Math.random() * 140,
          ageMs: 0,
          lifeMs: 580,
          spin: 0,
          scaleSpeed: -0.9,
        });
      }
      return;
    }

    // Beginner: classic Three Snails shell toss!
    const snailFrames = this.skillTexCache
      .get('beginner_ball')
      ?.map((f) => f.tex)
      .filter((t) => !t.destroyed);
    if (snailFrames && snailFrames.length > 0) {
      const sp = new Sprite(snailFrames[0]);
      sp.anchor.set(0.5);
      sp.scale.x = facing === 1 ? -1 : 1;
      sp.x = px + facing * 14;
      sp.y = py - 24;
      this.layer.addChild(sp);
      this.particles.push({
        g: sp,
        vx: facing * 330,
        vy: -55,
        ageMs: 0,
        lifeMs: 520,
        spin: facing * 12,
        scaleSpeed: 0,
        frames: snailFrames.length > 1 ? snailFrames : undefined,
        frameIdx: 0,
        frameElapsedMs: 0,
        frameDelayMs: 90,
      });
      return;
    }

    const shell = new Graphics();
    shell.circle(0, 0, 8).fill(0x60a5fa).stroke({ color: 0x1e3a8a, width: 2 });
    shell.x = px + facing * 14;
    shell.y = py - 24;
    this.layer.addChild(shell);
    this.particles.push({
      g: shell,
      vx: facing * 310,
      vy: -70,
      ageMs: 0,
      lifeMs: 520,
      spin: 12,
      scaleSpeed: 0,
    });
  }

  update(deltaMs: number): void {
    const dt = deltaMs / 1000;
    if (this.screenShakeMs > 0) {
      this.screenShakeMs = Math.max(0, this.screenShakeMs - deltaMs);
    }

    for (let i = this.frameAnims.length - 1; i >= 0; i--) {
      const a = this.frameAnims[i];
      a.elapsedMs += deltaMs;
      const curDelay = a.delays[a.frameIdx] ?? 75;
      if (a.elapsedMs >= curDelay) {
        a.elapsedMs -= curDelay;
        a.frameIdx++;
        if (a.frameIdx >= a.textures.length) {
          a.sprite.destroy({ texture: false, textureSource: false });
          this.frameAnims.splice(i, 1);
          continue;
        }
        const sx = a.facing === 1 ? -1 : 1;
        const origin = a.origins[a.frameIdx];
        a.sprite.texture = a.textures[a.frameIdx];
        a.sprite.x = Math.round(a.anchorX - origin.x * sx);
        a.sprite.y = Math.round(a.anchorY - origin.y);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.ageMs += deltaMs;
      p.g.x += p.vx * dt;
      p.g.y += p.vy * dt;
      p.g.rotation += p.spin * dt;
      if (p.frames && p.frames.length > 1 && p.g instanceof Sprite) {
        p.frameElapsedMs = (p.frameElapsedMs ?? 0) + deltaMs;
        const delay = p.frameDelayMs ?? 65;
        if (p.frameElapsedMs >= delay) {
          p.frameElapsedMs -= delay;
          p.frameIdx = ((p.frameIdx ?? 0) + 1) % p.frames.length;
          p.g.texture = p.frames[p.frameIdx];
        }
      }
      if (p.scaleSpeed !== 0) {
        const nextScale = Math.max(0.05, p.g.scale.x + p.scaleSpeed * dt);
        p.g.scale.set(nextScale);
      }
      p.g.alpha = Math.max(0, 1 - p.ageMs / p.lifeMs);
      if (p.ageMs >= p.lifeMs) {
        this.destroyParticleNode(p.g);
        this.particles.splice(i, 1);
      }
    }
  }

  private destroyParticleNode(node: Container): void {
    if (node instanceof Sprite) {
      node.destroy({ texture: false, textureSource: false });
    } else {
      node.destroy({ children: true });
    }
  }

  clear(): void {
    for (const p of this.particles) this.destroyParticleNode(p.g);
    this.particles = [];
    for (const a of this.frameAnims) a.sprite.destroy({ texture: false, textureSource: false });
    this.frameAnims = [];
    this.screenShakeMs = 0;
  }

  destroy(): void {
    this.clear();
    this.layer.destroy({ children: true });
  }
}
