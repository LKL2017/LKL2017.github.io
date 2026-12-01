import { Container, Graphics } from 'pixi.js';
import type { JobId } from '../types/game';

interface Particle {
  g: Graphics;
  vx: number;
  vy: number;
  ageMs: number;
  lifeMs: number;
  spin: number;
  scaleSpeed: number;
}

/**
 * Lightweight, high-nostalgia visual effects for the 5 classic 079 jobs
 * (Flash Jump trail, Teleport burst, Ice Burst, Shuriken fan, Arrow rain, Dragon Roar).
 */
export class SkillEffectSystem {
  readonly layer = new Container();
  private particles: Particle[] = [];
  private screenShakeMs = 0;

  getShakeOffset(): { x: number; y: number } {
    if (this.screenShakeMs <= 0) return { x: 0, y: 0 };
    const amp = Math.min(8, this.screenShakeMs / 35);
    return {
      x: (Math.random() - 0.5) * amp * 2,
      y: (Math.random() - 0.5) * amp * 2,
    };
  }

  spawnFlashJump(px: number, py: number, facing: -1 | 1): void {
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

  spawnJobSkill(job: JobId, px: number, py: number, facing: -1 | 1): void {
    if (job === 'thief') {
      // Shuriken fan
      for (let i = -2; i <= 2; i++) {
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
      return;
    }

    if (job === 'magician') {
      // Ice / Holy starburst ring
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
      // Arrow volley
      for (let i = 0; i < 6; i++) {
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
      return;
    }

    if (job === 'warrior') {
      // Dragon Roar shockwave + screen shake!
      this.screenShakeMs = 380;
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

    // Beginner: classic snail shell toss!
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

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.ageMs += deltaMs;
      p.g.x += p.vx * dt;
      p.g.y += p.vy * dt;
      p.g.rotation += p.spin * dt;
      if (p.scaleSpeed !== 0) {
        const nextScale = Math.max(0.05, p.g.scale.x + p.scaleSpeed * dt);
        p.g.scale.set(nextScale);
      }
      p.g.alpha = Math.max(0, 1 - p.ageMs / p.lifeMs);
      if (p.ageMs >= p.lifeMs) {
        p.g.destroy();
        this.particles.splice(i, 1);
      }
    }
  }

  clear(): void {
    for (const p of this.particles) p.g.destroy();
    this.particles = [];
    this.screenShakeMs = 0;
  }

  destroy(): void {
    this.clear();
    this.layer.destroy({ children: true });
  }
}
