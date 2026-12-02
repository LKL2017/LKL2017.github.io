import { Application, Graphics } from 'pixi.js';
import type { AvatarAppearance, CharacterPose, FaceExpression } from '../types/game';
import { PaperDollRenderer } from './PaperDollRenderer';
import { isAttackPose } from './WeaponFramework';

/**
 * Dedicated mini PixiJS stage for the Cash Shop & Salon live dressing room.
 * IMPORTANT: Never passes releaseGlobalResources: true on destroy so shared textures
 * used by the main MapScene remain untouched.
 */
export class PreviewScene {
  private app = new Application();
  private hostEl: HTMLElement;
  private doll: PaperDollRenderer | null = null;
  private shadow: Graphics | null = null;
  private lastAppearance: AvatarAppearance | null = null;
  private currentPose: CharacterPose = 'stand1';
  private currentFacing: -1 | 1 = -1;
  private destroyed = false;
  private initialized = false;

  constructor(hostEl: HTMLElement) {
    this.hostEl = hostEl;
  }

  async init(
    appearance: AvatarAppearance,
    pose: CharacterPose = 'stand1',
    expression: FaceExpression = 'default',
  ): Promise<void> {
    this.lastAppearance = appearance;
    this.currentPose = pose;
    await this.app.init({
      width: 220,
      height: 220,
      backgroundAlpha: 0,
      antialias: false,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      preference: 'webgl',
    });

    if (this.destroyed) {
      this.releaseApp();
      return;
    }

    this.initialized = true;
    this.hostEl.innerHTML = '';
    this.hostEl.appendChild(this.app.canvas);

    // Classic cozy shadow oval under character's feet
    const shadow = new Graphics();
    shadow.ellipse(0, 0, 34, 9).fill({ color: 0x0f172a, alpha: 0.25 });
    shadow.x = 110;
    shadow.y = 162;
    this.shadow = shadow;
    this.app.stage.addChild(shadow);

    this.doll = new PaperDollRenderer(appearance, undefined, 'preview');
    this.applyPreviewPose(pose);
    this.doll.setExpression(expression);
    this.doll.root.x = 110;
    this.doll.root.y = 160;
    this.doll.root.scale.set(1.65);
    this.app.stage.addChild(this.doll.root);

    this.app.ticker.add(this.onTick);
  }

  private applyPreviewPose(pose: CharacterPose): void {
    if (!this.doll) return;
    if (isAttackPose(pose)) {
      this.doll.setPreviewAttackCycle(true);
      return;
    }
    this.doll.setPreviewAttackCycle(false);
    if (pose === 'stand1') {
      this.doll.setPose(this.doll.getStandPose());
    } else if (pose === 'walk1') {
      this.doll.setPose(this.doll.getWalkPose());
    } else {
      this.doll.setPose(pose);
    }
  }

  updatePreview(
    appearance: AvatarAppearance,
    pose: CharacterPose,
    expression: FaceExpression,
    facing: -1 | 1,
  ): void {
    this.currentPose = pose;
    this.currentFacing = facing;
    if (!this.doll) return;
    if (appearance !== this.lastAppearance) {
      this.lastAppearance = appearance;
      this.doll.setAppearance(appearance);
    }
    this.applyPreviewPose(pose);
    this.doll.setExpression(expression);
    this.doll.setFacing(facing);
  }

  private onTick = (ticker: { deltaMS: number }): void => {
    if (!this.doll) return;
    // Keep stand1/walk1 synced once a newly selected 2H weapon finishes async loading
    if (this.currentPose === 'stand1') {
      this.doll.setPose(this.doll.getStandPose());
    } else if (this.currentPose === 'walk1') {
      this.doll.setPose(this.doll.getWalkPose());
    }
    const isAttackPreview = isAttackPose(this.currentPose);
    const isTallChair =
      this.currentPose === 'sit' && this.doll.getActiveChairOriginY() > 85;
    const targetScale = isTallChair ? 1.2 : isAttackPreview ? 1.32 : 1.65;
    const targetX = isAttackPreview ? (this.currentFacing === -1 ? 132 : 88) : 110;
    const targetY = isTallChair ? 186 : isAttackPreview ? 164 : 160;
    if (this.doll.root.scale.x !== targetScale) {
      this.doll.root.scale.set(targetScale);
    }
    if (this.doll.root.x !== targetX) {
      this.doll.root.x = targetX;
    }
    if (this.doll.root.y !== targetY) {
      this.doll.root.y = targetY;
    }
    if (this.shadow) {
      this.shadow.x = targetX;
      this.shadow.y = targetY + 2;
      this.shadow.scale.set(isTallChair ? 0.85 : isAttackPreview ? 0.82 : 1);
    }
    this.doll.update(Math.min(50, ticker.deltaMS));
  };

  private releaseApp(): void {
    const gl =
      (this.app.renderer as { gl?: WebGLRenderingContext | WebGL2RenderingContext } | undefined)
        ?.gl ?? null;
    this.app.destroy(
      { removeView: true, releaseGlobalResources: false },
      { children: true, texture: false, textureSource: false },
    );
    try {
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // Ignore if context is already lost
    }
  }

  destroy(): void {
    this.destroyed = true;
    if (this.initialized) {
      this.app.ticker.remove(this.onTick);
      this.doll?.destroy();
      this.releaseApp();
    }
  }
}
