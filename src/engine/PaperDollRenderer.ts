import { ColorMatrixFilter, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { assetLoader, resolveAssetUrl, resolveRelativeToJson } from './AssetLoader';
import { buildPixelChatBalloon, buildPixelNameTag, prewarmUiAtlas } from './PixelUiFactory';
import {
  canShowShield,
  getStrikeFrameIndex,
  isAttackPose,
  resolveWeaponProfile,
  type ResolvedWeaponProfile,
} from './WeaponFramework';
import type {
  ActionFrame,
  AfterimageAction,
  ChairMetaData,
  ItemMetaData,
  SkinData,
  SpritePartFrame,
  Vec2,
} from '../types/assets';
import type {
  AttackPose,
  AvatarAppearance,
  CharacterPose,
  FaceExpression,
  HairColorKey,
} from '../types/game';
import { HAIR_COLORS } from '../types/game';

export type PrewarmProfile = 'player' | 'bot' | 'preview' | 'mobile-showcase';

export interface AttackStrikeEvent {
  pose: AttackPose;
  profile: ResolvedWeaponProfile;
}

interface ActiveAttackState {
  pose: AttackPose;
  speedScale: number;
  strikeFrame: number;
  strikeFired: boolean;
  onStrike?: (ev: AttackStrikeEvent) => void;
}

interface ActiveAfterimageState {
  action: AfterimageAction;
  speedScale: number;
  frameIdx: number;
  elapsedMs: number;
  textures: (Texture | null)[];
  sprite: Sprite | null;
}

const HAIR_DYE_TINTS: Record<HairColorKey, [number, number, number] | null> = {
  black: null,
  red: [1.55, 0.45, 0.45],
  orange: [1.55, 0.92, 0.35],
  yellow: [1.55, 1.38, 0.42],
  green: [0.55, 1.35, 0.65],
  blue: [0.48, 0.85, 1.55],
  purple: [1.18, 0.65, 1.5],
  brown: [1.22, 0.86, 0.62],
};

function createHairDyeFilter(color: HairColorKey, forceBlack = false): ColorMatrixFilter | null {
  const lr = 0.299;
  const lg = 0.587;
  const lb = 0.114;
  if (color === 'black') {
    if (!forceBlack) return null;
    const f = new ColorMatrixFilter();
    f.matrix = [
      0.42 * lr, 0.42 * lg, 0.42 * lb, 0, 0,
      0.44 * lr, 0.44 * lg, 0.44 * lb, 0, 0,
      0.48 * lr, 0.48 * lg, 0.48 * lb, 0, 0,
      0,         0,         0,         1, 0,
    ];
    return f;
  }
  const rgb = HAIR_DYE_TINTS[color];
  if (!rgb) return null;
  const f = new ColorMatrixFilter();
  const [r, g, b] = rgb;
  // Convert to luminance first so non-black base hairs dye cleanly without hue pollution
  f.matrix = [
    r * lr, r * lg, r * lb, 0, (r - 0.5) * 0.14,
    g * lr, g * lg, g * lb, 0, (g - 0.5) * 0.14,
    b * lr, b * lg, b * lb, 0, (b - 0.5) * 0.14,
    0,      0,      0,      1, 0,
  ];
  return f;
}

function getPartOrigin(part: SpritePartFrame): Vec2 {
  return part.origin ?? part.originOrZero ?? { x: 0, y: 0 };
}

function getPartMap(part: SpritePartFrame): Record<string, Vec2> {
  return part.map ?? part.mapOffset ?? {};
}

function getFrameParts(frame: ActionFrame | undefined): Record<string, SpritePartFrame> {
  if (!frame) return {};
  return frame.parts ?? frame.effects ?? {};
}

function hasExplicitPoseFrames(meta: ItemMetaData, poses: string[]): boolean {
  for (const pose of poses) {
    if (meta.frames?.[pose]?.length || meta.frameBooks?.[pose]?.frames?.length) {
      return true;
    }
  }
  return false;
}

function getItemFrames(meta: ItemMetaData, pose: string): ActionFrame[] {
  if (meta.frames?.[pose]?.length) return meta.frames[pose];
  if (meta.frameBooks?.[pose]?.frames?.length) return meta.frameBooks[pose].frames;
  if (pose === 'ladder' || pose === 'rope') {
    const otherClimb = pose === 'ladder' ? 'rope' : 'ladder';
    if (meta.frames?.[otherClimb]?.length) return meta.frames[otherClimb];
    if (meta.frameBooks?.[otherClimb]?.frames?.length) return meta.frameBooks[otherClimb].frames;
    if (meta.frames?.backDefault?.length) return meta.frames.backDefault;
    if (meta.frameBooks?.backDefault?.frames?.length) return meta.frameBooks.backDefault.frames;
  }
  if (meta.frames?.default?.length) return meta.frames.default;
  if (meta.frameBooks?.default?.frames?.length) return meta.frameBooks.default.frames;
  if (meta.frames?.stand1?.length) return meta.frames.stand1;
  if (meta.frameBooks?.stand1?.frames?.length) return meta.frameBooks.stand1.frames;
  if (meta.frames?.walk1?.length) return [meta.frames.walk1[0]];
  if (meta.frameBooks?.walk1?.frames?.length) return [meta.frameBooks.walk1.frames[0]];
  if (meta.frames?.alert?.length) return meta.frames.alert;
  if (meta.frameBooks?.alert?.frames?.length) return meta.frameBooks.alert.frames;
  return [];
}

/**
 * Resolves the active item frame for a body frame index.
 * In GMS v83, some gloves and claws omit a specific body frame in 3-frame swings,
 * leaving a 2-element array:
 * - swingO1: keys [0, 2] (frame 1 omitted)
 * - swingO3: keys [0, 1] (frame 2 omitted)
 * - swingT2: keys [1, 2] (frame 0 omitted — body frame 0 has no separate arm)
 * - swingT3: keys [0, 1] (frame 2 omitted)
 */
function selectItemFrame(
  frames: ActionFrame[],
  pose: CharacterPose,
  frameIdx: number,
  bodyFrameCount: number,
): ActionFrame | null {
  if (frames.length === 0) return null;
  if (bodyFrameCount === 3 && frames.length === 2) {
    if (pose === 'swingO1') {
      if (frameIdx === 1) return null;
      return frameIdx === 0 ? frames[0] : frames[1];
    }
    if (pose === 'swingO3' || pose === 'swingT3') {
      if (frameIdx === 2) return null;
      return frames[frameIdx] ?? null;
    }
    if (pose === 'swingT2') {
      if (frameIdx === 0) return null;
      return frames[frameIdx - 1] ?? null;
    }
  }
  return frames[frameIdx % frames.length] ?? frames[0] ?? null;
}

/**
 * Pure offline 60fps MapleStory v079/v83 Paper-Doll renderer.
 * Reused across: Main Player, Cash Shop / Salon Preview, and AI Nostalgia Bots.
 */
export class PaperDollRenderer {
  readonly root = new Container();
  private readonly avatarLayer = new Container();
  private readonly afterimageLayer = new Container();
  private readonly chairBehindLayer = new Container();
  private readonly chairFrontLayer = new Container();
  private readonly nameTagContainer = new Container();
  private readonly chatBubbleContainer = new Container();
  private readonly fallbackGraphics = new Graphics();

  private appearance: AvatarAppearance;
  private pose: CharacterPose = 'stand1';
  private expression: FaceExpression = 'default';
  private facing: -1 | 1 = -1; // -1 = left (native Maple orientation), 1 = right

  private skinBundle: { data: SkinData; basePath: string } | null = null;
  private itemBundles = new Map<string, { data: ItemMetaData; basePath: string }>();
  private chairBundle: { data: ChairMetaData; basePath: string } | null = null;
  private weaponProfile: ResolvedWeaponProfile = resolveWeaponProfile(null);
  private attackCycleIdx = 0;
  private activeAttack: ActiveAttackState | null = null;
  private activeAfterimage: ActiveAfterimageState | null = null;
  private afterimageToken = 0;
  private previewAttackCycle = false;
  private previewAttackPauseMs = 0;
  private resolvedHairId = 30000;
  private useHairDyeFilter = false;
  private activeDyeFilter: ColorMatrixFilter | null = null;

  private poseElapsedMs = 0;
  private poseFrameIdx = 0;
  private chairElapsedMs = 0;
  private chairFrameIdx = 0;
  private blinkCooldownMs = 3800;
  private blinkRemainingMs = 0;
  private chatBubbleRemainingMs = 0;

  private loadVersion = 0;
  private renderVersion = 0;
  private dirtyRender = true;
  private retryFrameMs = 0;
  private isLoaded = false;
  private externalAttackActive = false;
  private prewarmProfile: PrewarmProfile;
  private activeAssetUrls = new Set<string>();

  constructor(
    initialAppearance: AvatarAppearance,
    displayName?: string,
    prewarmProfile: PrewarmProfile = 'player',
  ) {
    this.prewarmProfile = prewarmProfile;
    prewarmUiAtlas();
    this.appearance = {
      ...initialAppearance,
      equips: { ...initialAppearance.equips },
    };
    this.avatarLayer.sortableChildren = true;
    this.root.addChild(
      this.chairBehindLayer,
      this.avatarLayer,
      this.afterimageLayer,
      this.chairFrontLayer,
      this.nameTagContainer,
      this.chatBubbleContainer,
    );
    this.buildFallbackSilhouette();
    if (displayName) {
      this.setDisplayName(displayName);
    }
    void this.reloadAppearanceAssets();
  }

  private buildFallbackSilhouette(): void {
    this.fallbackGraphics.clear();
    // Cute chibi placeholder visible when offline assets haven't been merged yet
    this.fallbackGraphics.roundRect(-14, -42, 28, 28, 8).fill(0xffe0c2).stroke({ color: 0x3b2d22, width: 2 });
    this.fallbackGraphics.roundRect(-11, -16, 22, 16, 4).fill(0x4b8ef5).stroke({ color: 0x263959, width: 2 });
    this.fallbackGraphics.circle(-5, -28, 2.5).fill(0x222222);
    this.fallbackGraphics.circle(5, -28, 2.5).fill(0x222222);
    this.fallbackGraphics.zIndex = 1;
  }

  setDisplayName(name: string, isBot = false): void {
    this.clearUiContainer(this.nameTagContainer);
    this.nameTagContainer.addChild(buildPixelNameTag(name, isBot));
    this.nameTagContainer.y = 6;
  }

  showChatBubble(text: string, durationMs = 4500): void {
    this.clearUiContainer(this.chatBubbleContainer);
    this.chatBubbleRemainingMs = durationMs;
    this.chatBubbleContainer.addChild(buildPixelChatBalloon(text, 172));
    this.chatBubbleContainer.y = -84;
  }

  clearChatBubble(): void {
    this.clearUiContainer(this.chatBubbleContainer);
    this.chatBubbleRemainingMs = 0;
  }

  private clearUiContainer(container: Container): void {
    for (const child of container.removeChildren()) {
      child.destroy({ children: true, texture: false, textureSource: false });
    }
  }

  setFacing(facing: -1 | 1): void {
    if (this.facing === facing) return;
    this.facing = facing;
    // Classic Maple sprites face LEFT by default (scale.x = 1 => left, -1 => right)
    const sx = facing === -1 ? 1 : -1;
    this.avatarLayer.scale.x = sx;
    this.afterimageLayer.scale.x = sx;
    this.chairBehindLayer.scale.x = sx;
    this.chairFrontLayer.scale.x = sx;
    if (this.pose === 'sit') {
      this.dirtyRender = true;
    }
  }

  setPose(pose: CharacterPose): void {
    if (this.activeAttack && !isAttackPose(pose)) {
      this.activeAttack = null;
    }
    if (this.pose === pose) return;
    this.pose = pose;
    this.poseElapsedMs = 0;
    this.poseFrameIdx = 0;
    this.dirtyRender = true;
  }

  getWeaponProfile(): ResolvedWeaponProfile {
    return this.weaponProfile;
  }

  getStandPose(): 'stand1' | 'stand2' {
    return this.weaponProfile.standPose;
  }

  getWalkPose(): 'walk1' | 'walk2' {
    return this.weaponProfile.walkPose;
  }

  isAttackPlaying(): boolean {
    return this.activeAttack !== null || this.externalAttackActive;
  }

  hasPose(pose: CharacterPose): boolean {
    return Boolean(this.skinBundle?.data.body[pose]?.length);
  }

  getBodyFrameDelays(pose: AttackPose): number[] {
    const frames = this.skinBundle?.data.body[pose] ?? this.skinBundle?.data.body.swingO1 ?? [];
    return frames.map((f) => f.delay ?? 200);
  }

  setExternalAttackFrame(pose: AttackPose | null, frameIdx: number): void {
    if (pose === null) {
      this.externalAttackActive = false;
      return;
    }
    this.externalAttackActive = true;
    this.activeAttack = null;
    if (this.pose !== pose || this.poseFrameIdx !== frameIdx) {
      this.pose = pose;
      this.poseFrameIdx = frameIdx;
      this.poseElapsedMs = 0;
      this.dirtyRender = true;
    }
  }

  triggerAfterimage(pose: AttackPose, speedScale: number): void {
    this.spawnAfterimageForAttack(pose, speedScale);
  }

  cancelAttack(): void {
    this.activeAttack = null;
    this.externalAttackActive = false;
    this.clearAfterimage();
  }

  /**
   * Starts a complete, non-looping weapon attack animation driven by the equipped
   * weapon's framework profile (cycle of poses, attack-speed timing, strike callback,
   * and authentic GMS v83 afterimage slash arc).
   */
  playAttack(options?: {
    pose?: AttackPose;
    speedMultiplier?: number;
    onStrike?: (ev: AttackStrikeEvent) => void;
  }): AttackPose {
    const poses = this.weaponProfile.attackPoses;
    let chosenPose: AttackPose;
    if (options?.pose === 'proneStab' && this.skinBundle?.data.body.proneStab?.length) {
      chosenPose = 'proneStab';
    } else {
      chosenPose =
        options?.pose && poses.includes(options.pose)
          ? options.pose
          : poses[this.attackCycleIdx % Math.max(1, poses.length)] ?? 'swingO1';
      this.attackCycleIdx = (this.attackCycleIdx + 1) % Math.max(1, poses.length);
    }

    const bodyFrames = this.skinBundle?.data.body[chosenPose] ?? this.skinBundle?.data.body.swingO1 ?? [];
    const strikeFrame = getStrikeFrameIndex(chosenPose, Math.max(1, bodyFrames.length));

    this.activeAttack = {
      pose: chosenPose,
      speedScale: this.weaponProfile.speedScale * (options?.speedMultiplier ?? 1),
      strikeFrame,
      strikeFired: false,
      onStrike: options?.onStrike,
    };
    this.pose = chosenPose;
    this.poseFrameIdx = 0;
    this.poseElapsedMs = 0;
    this.dirtyRender = true;

    if (strikeFrame === 0) {
      this.triggerActiveAttackStrike();
    }
    return chosenPose;
  }

  setPreviewAttackCycle(enabled: boolean): void {
    if (this.previewAttackCycle === enabled) return;
    this.previewAttackCycle = enabled;
    this.previewAttackPauseMs = 0;
    if (enabled) {
      this.attackCycleIdx = 0;
      this.playAttack();
    } else {
      this.cancelAttack();
    }
  }

  setExpression(expr: FaceExpression): void {
    if (this.expression === expr) return;
    this.expression = expr;
    this.dirtyRender = true;
  }

  setAppearance(next: AvatarAppearance): void {
    this.appearance = {
      ...next,
      equips: { ...next.equips },
    };
    void this.reloadAppearanceAssets();
  }

  private async reloadAppearanceAssets(): Promise<void> {
    const token = ++this.loadVersion;
    const app = this.appearance;

    // Check if an authentic color-variant hair ID exists in the offline pack
    const colorEntry = HAIR_COLORS.find((c) => c.key === app.hairColor);
    const baseHairId = Math.floor(app.hairId / 10) * 10;
    const targetColorHairId = colorEntry ? baseHairId + colorEntry.offset : app.hairId;
    const hasNativeTarget = Boolean(colorEntry) && assetLoader.hasHairId(targetColorHairId);
    const hasNativeBaseBlack = assetLoader.hasHairId(baseHairId);

    const hairIdToLoad = hasNativeTarget
      ? targetColorHairId
      : hasNativeBaseBlack
        ? baseHairId
        : app.hairId;
    const isLoadedIdNonBlack = hairIdToLoad % 10 !== 0;
    const shouldDye = !hasNativeTarget && (app.hairColor !== 'black' || isLoadedIdNonBlack);

    const equipEntries: [string, number][] = [];
    if (hairIdToLoad) equipEntries.push(['hair', hairIdToLoad]);
    if (app.faceId) equipEntries.push(['face', app.faceId]);
    for (const [slot, id] of Object.entries(app.equips)) {
      if (typeof id === 'number') {
        equipEntries.push([slot, id]);
      }
    }

    const [skinRes, chairRes, ...itemResults] = await Promise.all([
      assetLoader.loadSkin(app.skinId),
      app.chairId ? assetLoader.loadChairMeta(app.chairId) : Promise.resolve(null),
      ...equipEntries.map(([, id]) => assetLoader.loadItemMeta(id)),
    ]);

    if (token !== this.loadVersion) return;

    const chairChanged = this.chairBundle?.data.id !== chairRes?.data.id;
    this.skinBundle = skinRes;
    this.chairBundle = chairRes;
    if (chairChanged) {
      this.chairFrameIdx = 0;
      this.chairElapsedMs = 0;
    }
    this.resolvedHairId = hairIdToLoad;
    this.useHairDyeFilter = shouldDye;
    this.activeDyeFilter = shouldDye
      ? createHairDyeFilter(app.hairColor, isLoadedIdNonBlack)
      : null;

    this.itemBundles.clear();
    equipEntries.forEach(([slot], idx) => {
      const res = itemResults[idx];
      if (res) this.itemBundles.set(slot, res);
    });

    const prevWeaponId = this.weaponProfile.weaponType;
    const prevArchetype = this.weaponProfile.archetype;
    this.weaponProfile = resolveWeaponProfile(
      this.itemBundles.get('weapon')?.data,
      this.skinBundle?.data,
    );
    if (
      prevWeaponId !== this.weaponProfile.weaponType ||
      prevArchetype !== this.weaponProfile.archetype
    ) {
      this.attackCycleIdx = 0;
    }

    if (this.previewAttackCycle) {
      this.attackCycleIdx = 0;
      this.previewAttackPauseMs = 0;
      this.playAttack();
    } else if (
      this.activeAttack &&
      this.activeAttack.pose !== 'proneStab' &&
      !this.weaponProfile.attackPoses.includes(this.activeAttack.pose)
    ) {
      this.cancelAttack();
    }

    this.isLoaded = true;
    this.dirtyRender = true;
    this.prewarmCorePoseTextures();
  }

  setPrewarmProfile(profile: PrewarmProfile): void {
    this.prewarmProfile = profile;
  }

  getActiveAssetUrls(): Set<string> {
    return new Set(this.activeAssetUrls);
  }

  private prewarmCorePoseTextures(): void {
    const urls = new Set<string>();
    const warmPoses: CharacterPose[] =
      this.prewarmProfile === 'bot'
        ? Array.from(
            new Set<CharacterPose>([
              this.weaponProfile.standPose,
              this.weaponProfile.walkPose,
              'stand1',
              'walk1',
              'jump',
              'sit',
            ]),
          )
        : this.prewarmProfile === 'preview'
          ? [this.pose]
          : this.prewarmProfile === 'mobile-showcase'
            ? Array.from(
                new Set<CharacterPose>(
                  [
                    this.weaponProfile.standPose,
                    ...(this.weaponProfile.attackPoses[0] ? [this.weaponProfile.attackPoses[0]] : []),
                  ],
                ),
              )
            : Array.from(
                new Set<CharacterPose>([
                  this.weaponProfile.standPose,
                  this.weaponProfile.walkPose,
                  'stand1',
                  'walk1',
                  'jump',
                  'ladder',
                  'rope',
                  'prone',
                  'proneStab',
                  ...this.weaponProfile.attackPoses,
                ]),
              );

    if (this.skinBundle) {
      const { data, basePath } = this.skinBundle;
      for (const pose of warmPoses) {
        for (const frame of data.body[pose] ?? []) {
          for (const part of Object.values(getFrameParts(frame))) {
            if (part.file) urls.add(resolveRelativeToJson(basePath, part.file));
          }
        }
      }
      for (const raw of [data.head.front, data.head.back]) {
        const parts = Array.isArray(raw)
          ? getFrameParts(raw[0])
          : raw && ('parts' in raw || 'effects' in raw)
            ? getFrameParts(raw as ActionFrame)
            : ((raw ?? {}) as Record<string, SpritePartFrame>);
        for (const part of Object.values(parts)) {
          if (part.file) urls.add(resolveRelativeToJson(basePath, part.file));
        }
      }
    }

    for (const [slot, bundle] of this.itemBundles.entries()) {
      if (slot === 'face') {
        for (const frame of getItemFrames(bundle.data, 'default')) {
          for (const part of Object.values(getFrameParts(frame))) {
            if (part.file) urls.add(resolveRelativeToJson(bundle.basePath, part.file));
          }
        }
        continue;
      }
      for (const pose of warmPoses) {
        for (const frame of getItemFrames(bundle.data, pose)) {
          for (const part of Object.values(getFrameParts(frame))) {
            if (part.file) urls.add(resolveRelativeToJson(bundle.basePath, part.file));
          }
        }
      }
    }

    if (this.chairBundle && (this.prewarmProfile === 'bot' || this.pose === 'sit')) {
      for (const cf of this.chairBundle.data.frames) {
        if (cf.file) urls.add(resolveRelativeToJson(this.chairBundle.basePath, cf.file));
      }
    }

    // Prewarm weapon slash afterimage textures only for active player
    if (
      (this.prewarmProfile === 'player' || this.prewarmProfile === 'mobile-showcase') &&
      this.weaponProfile.afterImageType
    ) {
      const afterimagePoses =
        this.prewarmProfile === 'mobile-showcase'
          ? this.weaponProfile.attackPoses.slice(0, 1)
          : [...this.weaponProfile.attackPoses, 'proneStab' as const];
      for (const pose of afterimagePoses) {
        const ai = assetLoader.getAfterimageAction(this.weaponProfile.afterImageType, pose);
        for (const f of ai?.frames ?? []) {
          if (f.file) urls.add(resolveAssetUrl(f.file));
        }
      }
    }

    this.activeAssetUrls = new Set(urls);
    for (const url of urls) {
      if (url) void assetLoader.loadTexture(url);
    }
  }

  private clearAfterimage(): void {
    this.afterimageToken++;
    if (this.activeAfterimage?.sprite) {
      this.activeAfterimage.sprite.destroy({ texture: false, textureSource: false });
    }
    this.activeAfterimage = null;
    this.clearLayerSprites(this.afterimageLayer);
  }

  private spawnAfterimageForAttack(pose: AttackPose, speedScale: number): void {
    const aiAction = assetLoader.getAfterimageAction(this.weaponProfile.afterImageType, pose);
    if (!aiAction || aiAction.frames.length === 0) return;

    this.clearAfterimage();
    const token = this.afterimageToken;

    void Promise.all(aiAction.frames.map((f) => assetLoader.loadTexture(f.file))).then((textures) => {
      if (token !== this.afterimageToken) return;
      const firstTex = textures[0];
      if (!firstTex) return;

      const firstFrame = aiAction.frames[0];
      const sp = new Sprite(firstTex);
      sp.x = -Math.round(firstFrame.origin.x);
      sp.y = -Math.round(firstFrame.origin.y);
      sp.alpha = (firstFrame.a0 ?? 255) / 255;
      this.clearLayerSprites(this.afterimageLayer);
      this.afterimageLayer.addChild(sp);

      this.activeAfterimage = {
        action: aiAction,
        speedScale: Math.max(0.65, speedScale),
        frameIdx: 0,
        elapsedMs: 0,
        textures,
        sprite: sp,
      };
    });
  }

  private updateAfterimage(deltaMs: number): void {
    const ai = this.activeAfterimage;
    if (!ai || !ai.sprite) return;

    const frame = ai.action.frames[ai.frameIdx];
    if (!frame) {
      this.clearAfterimage();
      return;
    }

    const duration = Math.max(30, Math.round(frame.delay * ai.speedScale));
    ai.elapsedMs += deltaMs;

    if (ai.elapsedMs >= duration) {
      ai.elapsedMs -= duration;
      ai.frameIdx++;
      if (ai.frameIdx >= ai.action.frames.length) {
        this.clearAfterimage();
        return;
      }
      const nextFrame = ai.action.frames[ai.frameIdx];
      const nextTex = ai.textures[ai.frameIdx];
      if (!nextTex) {
        this.clearAfterimage();
        return;
      }
      ai.sprite.texture = nextTex;
      ai.sprite.x = -Math.round(nextFrame.origin.x);
      ai.sprite.y = -Math.round(nextFrame.origin.y);
    }

    const curFrame = ai.action.frames[ai.frameIdx];
    const curDur = Math.max(30, Math.round(curFrame.delay * ai.speedScale));
    const t = Math.min(1, ai.elapsedMs / curDur);
    const a0 = (curFrame.a0 ?? 255) / 255;
    const a1 = (curFrame.a1 ?? 0) / 255;
    ai.sprite.alpha = Math.max(0, Math.min(1, a0 + (a1 - a0) * t));
  }

  private triggerActiveAttackStrike(): void {
    if (!this.activeAttack || this.activeAttack.strikeFired) return;
    this.activeAttack.strikeFired = true;
    const { pose, speedScale, onStrike } = this.activeAttack;
    this.spawnAfterimageForAttack(pose, speedScale);
    onStrike?.({ pose, profile: this.weaponProfile });
  }

  update(deltaMs: number, advancePose = true): void {
    if (this.chatBubbleRemainingMs > 0) {
      this.chatBubbleRemainingMs -= deltaMs;
      if (this.chatBubbleRemainingMs <= 0) {
        this.clearChatBubble();
      }
    }

    // Natural idle blinking when expression is default
    if (this.expression === 'default') {
      if (this.blinkRemainingMs > 0) {
        this.blinkRemainingMs -= deltaMs;
        if (this.blinkRemainingMs <= 0) {
          this.dirtyRender = true;
        }
      } else {
        this.blinkCooldownMs -= deltaMs;
        if (this.blinkCooldownMs <= 0) {
          this.blinkRemainingMs = 130;
          this.blinkCooldownMs = 3000 + Math.random() * 3500;
          this.dirtyRender = true;
        }
      }
    }

    // Advance body pose animation (one-shot attack clip vs looping locomotion/idle)
    const bodyFrames = this.getActiveBodyFrames();
    if (this.activeAttack) {
      if (bodyFrames.length > 0) {
        const clampedIdx = Math.min(this.poseFrameIdx, bodyFrames.length - 1);
        const currentFrame = bodyFrames[clampedIdx];
        const rawDelay = Math.max(60, Math.abs(currentFrame?.delay ?? 200));
        const scaledDelay = Math.max(45, Math.round(rawDelay * this.activeAttack.speedScale));
        this.poseElapsedMs += deltaMs;

        while (this.activeAttack && this.poseElapsedMs >= scaledDelay) {
          this.poseElapsedMs -= scaledDelay;
          if (this.poseFrameIdx + 1 < bodyFrames.length) {
            this.poseFrameIdx++;
            this.dirtyRender = true;
            if (this.poseFrameIdx >= this.activeAttack.strikeFrame) {
              this.triggerActiveAttackStrike();
            }
          } else {
            // Completed the full attack animation (100% of frames played!)
            if (!this.activeAttack.strikeFired) {
              this.triggerActiveAttackStrike();
            }
            this.activeAttack = null;
            if (this.previewAttackCycle) {
              this.previewAttackPauseMs = 260;
              this.pose = this.weaponProfile.standPose;
              this.poseFrameIdx = 0;
              this.poseElapsedMs = 0;
              this.dirtyRender = true;
            }
            break;
          }
          // Re-check next frame's scaled delay cleanly on the next tick
          break;
        }
      } else {
        this.activeAttack = null;
      }
    } else if (this.previewAttackCycle) {
      this.previewAttackPauseMs -= deltaMs;
      if (this.previewAttackPauseMs <= 0) {
        this.playAttack();
      }
    } else if (!this.externalAttackActive && advancePose && bodyFrames.length > 1) {
      const currentFrame = bodyFrames[this.poseFrameIdx % bodyFrames.length];
      const delay = Math.max(60, Math.abs(currentFrame?.delay ?? 200));
      this.poseElapsedMs += deltaMs;
      if (this.poseElapsedMs >= delay) {
        this.poseElapsedMs -= delay;
        this.poseFrameIdx = (this.poseFrameIdx + 1) % bodyFrames.length;
        this.dirtyRender = true;
      }
    }

    this.updateAfterimage(deltaMs);

    // Advance chair animation when sitting
    if (this.pose === 'sit' && this.chairBundle && this.chairBundle.data.frames.length > 1) {
      const frames = this.chairBundle.data.frames;
      const cf = frames[this.chairFrameIdx % frames.length];
      const delay = Math.max(80, Math.abs(cf?.delay ?? 180));
      this.chairElapsedMs += deltaMs;
      if (this.chairElapsedMs >= delay) {
        this.chairElapsedMs -= delay;
        this.chairFrameIdx = (this.chairFrameIdx + 1) % frames.length;
        this.dirtyRender = true;
      }
    }

    if (this.retryFrameMs > 0) {
      this.retryFrameMs = Math.max(0, this.retryFrameMs - deltaMs);
      if (this.retryFrameMs === 0) this.dirtyRender = true;
    }

    if (this.dirtyRender) {
      this.dirtyRender = false;
      void this.rebuildSprites();
    }
  }

  private getActiveBodyFrames(): ActionFrame[] {
    if (!this.skinBundle) return [];
    const b = this.skinBundle.data.body;
    return b[this.pose] ?? b.stand1 ?? [];
  }

  private async rebuildSprites(): Promise<void> {
    const token = this.loadVersion;
    const renderToken = ++this.renderVersion;

    if (!this.isLoaded || !this.skinBundle) {
      this.avatarLayer.removeChildren();
      this.chairBehindLayer.removeChildren();
      this.chairFrontLayer.removeChildren();
      this.avatarLayer.addChild(this.fallbackGraphics);
      return;
    }

    const bodyFrames = this.getActiveBodyFrames();
    if (bodyFrames.length === 0) {
      this.avatarLayer.removeChildren();
      this.avatarLayer.addChild(this.fallbackGraphics);
      return;
    }

    const frameIdx = this.poseFrameIdx % bodyFrames.length;
    const bodyFrame = bodyFrames[frameIdx];
    const bodyParts = getFrameParts(bodyFrame);
    const bodyCore = bodyParts.body ?? Object.values(bodyParts)[0];
    if (!bodyCore) return;

    const isBackPose = this.pose === 'ladder' || this.pose === 'rope';
    const bodyOrigin = getPartOrigin(bodyCore);
    // WZ map points are relative to the sprite origin. The core body's origin is at the feet.
    const bodyMap = getPartMap(bodyCore);
    const navelWorld = bodyMap.navel ?? { x: 0, y: -18 };
    const neckWorld = bodyMap.neck ?? { x: 0, y: -32 };

    // Resolve head frame (front vs back)
    const headRaw = this.skinBundle.data.head[isBackPose ? 'back' : 'front'] ?? this.skinBundle.data.head.front;
    let headParts: Record<string, SpritePartFrame> = {};
    if (Array.isArray(headRaw)) {
      headParts = getFrameParts(headRaw[0]);
    } else if (headRaw && ('parts' in headRaw || 'effects' in headRaw)) {
      headParts = getFrameParts(headRaw as ActionFrame);
    } else if (headRaw) {
      headParts = headRaw as Record<string, SpritePartFrame>;
    }

    const headCore = headParts.head ?? Object.values(headParts)[0];
    const headMap = headCore ? getPartMap(headCore) : {};
    const headNeck = headMap.neck ?? { x: 0, y: 0 };

    const headBasePos: Vec2 = {
      x: neckWorld.x - headNeck.x,
      y: neckWorld.y - headNeck.y,
    };

    let browWorld: Vec2;
    if (headMap.brow) {
      browWorld = {
        x: headBasePos.x + headMap.brow.x,
        y: headBasePos.y + headMap.brow.y,
      };
    } else {
      // Back head sprite omits map.brow; align with front head's neck->brow vector
      const frontRaw = this.skinBundle.data.head.front;
      const frontParts = Array.isArray(frontRaw)
        ? getFrameParts(frontRaw[0])
        : frontRaw && ('parts' in frontRaw || 'effects' in frontRaw)
          ? getFrameParts(frontRaw as ActionFrame)
          : ((frontRaw ?? {}) as Record<string, SpritePartFrame>);
      const frontCore = frontParts.head ?? Object.values(frontParts)[0];
      const frontMap = frontCore ? getPartMap(frontCore) : {};
      const frontNeck = frontMap.neck ?? { x: 0, y: 15 };
      const frontBrow = frontMap.brow ?? { x: -4, y: -5 };
      browWorld = {
        x: neckWorld.x,
        y: neckWorld.y + (frontBrow.y - frontNeck.y),
      };
    }

    // Arm hand anchor (if present)
    const armPart = bodyParts.arm ?? bodyParts.armOverHair;
    const armMap = armPart ? getPartMap(armPart) : {};
    const armNavel = armMap.navel ?? navelWorld;
    const armHand = armMap.hand ?? { x: 0, y: 5 };
    const handWorld: Vec2 = bodyMap.hand ?? {
      x: navelWorld.x - armNavel.x + armHand.x,
      y: navelWorld.y - armNavel.y + armHand.y,
    };

    // Left-hand handMove anchor (used in alert pose by lHand and lGlove)
    const lHandPart = bodyParts.lHand;
    const lHandMap = lHandPart ? getPartMap(lHandPart) : {};
    const handMoveWorld: Vec2 = lHandMap.handMove ?? { x: -11, y: -20 };

    // Check cap vslots for hair occlusion
    const capBundle = this.itemBundles.get('cap');
    const rawVslots = capBundle?.data.vslots;
    const vslotStr = Array.isArray(rawVslots) ? rawVslots.join('') : String(rawVslots ?? '');
    const isSolidCap = Boolean(capBundle) && capBundle?.data.id !== 1002186;
    const hideHairOverHead =
      isSolidCap && (vslotStr.includes('H1') || vslotStr.includes('H2'));
    const hideFrontHair = isSolidCap && (vslotStr.includes('Hf') || vslotStr.includes('H3'));
    const hideBackHair =
      isSolidCap && (vslotStr.includes('H1') || vslotStr.includes('H5') || vslotStr.includes('Hb'));
    const hideBackHairBelowCap = isSolidCap && vslotStr.includes('Hb');

    interface DrawTask {
      url: string;
      x: number;
      y: number;
      zIndex: number;
      isHair: boolean;
    }
    const drawTasks: DrawTask[] = [];

    const pushPart = (
      part: SpritePartFrame,
      basePath: string,
      anchorType: 'body' | 'head' | 'navel' | 'brow' | 'hand',
      isHair = false,
      fallbackZ?: string,
    ) => {
      const src = part.file
        ? resolveRelativeToJson(basePath, part.file)
        : part.image
          ? part.image.startsWith('data:')
            ? part.image
            : `data:image/png;base64,${part.image}`
          : '';
      if (!src) return;

      const origin = getPartOrigin(part);
      const pMap = getPartMap(part);
      let x = -origin.x;
      let y = -origin.y;

      if (anchorType === 'body') {
        if (pMap.navel) {
          x = navelWorld.x - pMap.navel.x - origin.x;
          y = navelWorld.y - pMap.navel.y - origin.y;
        } else if (fallbackZ === 'arm' || fallbackZ === 'armOverHair') {
          x = navelWorld.x - armNavel.x - origin.x;
          y = navelWorld.y - armNavel.y - origin.y;
        } else {
          x = -origin.x;
          y = -origin.y;
        }
      } else if (anchorType === 'head') {
        x = headBasePos.x - origin.x;
        y = headBasePos.y - origin.y;
      } else if (anchorType === 'brow') {
        const ref = pMap.brow ?? { x: 0, y: 0 };
        x = browWorld.x - ref.x - origin.x;
        y = browWorld.y - ref.y - origin.y;
      } else if (anchorType === 'hand') {
        if (pMap.hand) {
          x = handWorld.x - pMap.hand.x - origin.x;
          y = handWorld.y - pMap.hand.y - origin.y;
        } else if (pMap.navel) {
          x = navelWorld.x - pMap.navel.x - origin.x;
          y = navelWorld.y - pMap.navel.y - origin.y;
        } else if (pMap.handMove) {
          x = handMoveWorld.x - pMap.handMove.x - origin.x;
          y = handMoveWorld.y - pMap.handMove.y - origin.y;
        }
      } else if (!pMap.navel && pMap.hand) {
        x = handWorld.x - pMap.hand.x - origin.x;
        y = handWorld.y - pMap.hand.y - origin.y;
      } else if (!pMap.navel && pMap.handMove) {
        x = handMoveWorld.x - pMap.handMove.x - origin.x;
        y = handMoveWorld.y - pMap.handMove.y - origin.y;
      } else {
        const ref = pMap.navel ?? { x: 0, y: 0 };
        x = navelWorld.x - ref.x - origin.x;
        y = navelWorld.y - ref.y - origin.y;
      }

      const zName = part.z ?? part.position ?? fallbackZ;
      drawTasks.push({
        url: src,
        x,
        y,
        zIndex: assetLoader.getZOrder(zName),
        isHair,
      });
    };

    // 1. Body parts
    for (const [partName, part] of Object.entries(bodyParts)) {
      if (partName === 'body') {
        // Primary body sprite anchored straight at origin
        const src = part.file
          ? resolveRelativeToJson(this.skinBundle.basePath, part.file)
          : part.image
            ? `data:image/png;base64,${part.image}`
            : '';
        if (src) {
          drawTasks.push({
            url: src,
            x: -bodyOrigin.x,
            y: -bodyOrigin.y,
            zIndex: assetLoader.getZOrder(isBackPose ? 'backBody' : (part.z ?? 'body')),
            isHair: false,
          });
        }
      } else {
        if (isBackPose && partName === 'arm') {
          continue;
        }
        const pMap = getPartMap(part);
        if ((partName === 'lHand' || partName === 'rHand') && !pMap.navel && !pMap.hand && !pMap.handMove) {
          continue;
        }
        pushPart(part, this.skinBundle.basePath, 'body', false, partName);
      }
    }

    // 2. Head parts
    for (const [partName, part] of Object.entries(headParts)) {
      pushPart(part, this.skinBundle.basePath, 'head', false, partName);
    }

    // 3. Face (front poses only)
    const faceBundle = this.itemBundles.get('face');
    if (faceBundle && !isBackPose) {
      const activeExpr =
        this.expression === 'default' && this.blinkRemainingMs > 0 ? 'blink' : this.expression;
      const faceFrames = getItemFrames(faceBundle.data, activeExpr);
      const faceFrame = faceFrames[0];
      for (const [partName, part] of Object.entries(getFrameParts(faceFrame))) {
        pushPart(part, faceBundle.basePath, 'brow', false, partName);
      }
    }

    // 4. Hair
    const hairBundle = this.itemBundles.get('hair');
    if (hairBundle) {
      const hairFrames = getItemFrames(hairBundle.data, this.pose);
      const hairFrame = hairFrames[frameIdx % Math.max(1, hairFrames.length)] ?? hairFrames[0];
      const hairParts = getFrameParts(hairFrame);
      const hasBackHair = Object.entries(hairParts).some(
        ([k, p]) => k === 'backHair' || p.z === 'backHair',
      );
      const hasBackHairBelowCapNarrow = Object.entries(hairParts).some(
        ([k, p]) => k === 'backHairBelowCapNarrow' || p.z === 'backHairBelowCapNarrow',
      );
      for (const [partName, part] of Object.entries(hairParts)) {
        const zName = part.z ?? part.position ?? partName;
        if (isBackPose) {
          if (hideBackHair && (partName === 'backHair' || zName === 'backHair')) {
            continue;
          }
          const isBackHairUnderCap =
            partName === 'backHairBelowCap' ||
            partName === 'backHairBelowCapNarrow' ||
            partName === 'backHairBelowCapWide' ||
            zName === 'backHairBelowCap' ||
            zName === 'backHairBelowCapNarrow' ||
            zName === 'backHairBelowCapWide';
          if (
            isBackHairUnderCap &&
            (hideBackHairBelowCap || (!isSolidCap && hasBackHair))
          ) {
            continue;
          }
          if (
            hasBackHairBelowCapNarrow &&
            (partName === 'backHairBelowCapWide' || zName === 'backHairBelowCapWide')
          ) {
            continue;
          }
        } else {
          if (hideHairOverHead && (partName === 'hairOverHead' || zName === 'hairOverHead')) {
            continue;
          }
          if (
            hideFrontHair &&
            (partName === 'hair' ||
              partName === 'hairBelowBody' ||
              zName === 'hair' ||
              zName === 'hairBelowBody')
          ) {
            continue;
          }
        }
        pushPart(part, hairBundle.basePath, 'brow', true, partName);
      }
    }

    // 5. All other equips
    const equipAnchorBySlot: Record<string, 'brow' | 'navel' | 'hand'> = {
      cap: 'brow',
      eyeAcc: 'brow',
      faceAcc: 'brow',
      earring: 'brow',
      longcoat: 'navel',
      coat: 'navel',
      pants: 'navel',
      cape: 'navel',
      shoes: 'navel',
      glove: 'navel',
      weapon: 'hand',
      shield: 'navel',
    };

    for (const [slot, bundle] of this.itemBundles.entries()) {
      if (slot === 'hair' || slot === 'face') continue;
      if (isBackPose && (slot === 'eyeAcc' || slot === 'faceAcc')) continue;
      if (slot === 'weapon') {
        if (isBackPose && !hasExplicitPoseFrames(bundle.data, ['ladder', 'rope', 'backDefault'])) {
          continue;
        }
        if (this.pose === 'sit' && !hasExplicitPoseFrames(bundle.data, ['sit'])) {
          continue;
        }
      }
      if (slot === 'shield') {
        if (!canShowShield(this.weaponProfile)) continue;
        if (isBackPose && !hasExplicitPoseFrames(bundle.data, ['ladder', 'rope', 'backDefault'])) {
          continue;
        }
        if (this.pose === 'sit' && !hasExplicitPoseFrames(bundle.data, ['sit'])) {
          continue;
        }
      }
      const frames = getItemFrames(bundle.data, this.pose);
      const frame = selectItemFrame(frames, this.pose, frameIdx, bodyFrames.length);
      if (!frame) continue;
      const anchor = equipAnchorBySlot[slot] ?? 'navel';
      for (const [partName, part] of Object.entries(getFrameParts(frame))) {
        pushPart(part, bundle.basePath, anchor, false, partName);
      }
    }

    // Chair sprite (only when sitting)
    let chairTexture: Texture | null = null;
    let chairOrigin: Vec2 = { x: 0, y: 0 };
    let chairInFront = false;
    let bodyRelMove: Vec2 = { x: 0, y: 0 };

    if (this.pose === 'sit' && this.chairBundle && this.chairBundle.data.frames.length > 0) {
      const cf = this.chairBundle.data.frames[this.chairFrameIdx % this.chairBundle.data.frames.length];
      chairOrigin = cf.origin ?? { x: 25, y: 36 };
      bodyRelMove = this.chairBundle.data.bodyRelMove ?? { x: 0, y: 0 };
      const zVal = this.chairBundle.data.z;
      chairInFront = zVal === 1 || zVal === 'front';
      chairTexture = await assetLoader.loadTexture(
        resolveRelativeToJson(this.chairBundle.basePath, cf.file),
      );
    }

    // Load all part textures in parallel
    const textures = await Promise.all(drawTasks.map((t) => assetLoader.loadTexture(t.url)));
    if (token !== this.loadVersion || renderToken !== this.renderVersion) return;

    // A failed texture must leave the previous complete pose on screen, including its clothes.
    if (textures.some(texture => !texture)) {
      this.retryFrameMs = 350;
      return;
    }
    this.retryFrameMs = 0;

    // Sort deterministically by zIndex so equal-z parts preserve stable visual order
    const orderedEntries = drawTasks
      .map((task, idx) => ({ task, tex: textures[idx], order: idx }))
      .sort((a, b) => a.task.zIndex - b.task.zIndex || a.order - b.order);

    // Commit to PixiJS display list and dispose transient sprites (keep shared textures & fallbackGraphics)
    this.clearLayerSprites(this.avatarLayer);
    this.clearLayerSprites(this.chairBehindLayer);
    this.clearLayerSprites(this.chairFrontLayer);

    this.avatarLayer.x = this.pose === 'sit' ? bodyRelMove.x * (this.facing === -1 ? 1 : -1) : 0;
    this.avatarLayer.y = this.pose === 'sit' ? bodyRelMove.y : 0;

    let renderedCount = 0;
    for (const { task, tex } of orderedEntries) {
      if (!tex) continue;
      const sp = new Sprite(tex);
      sp.x = Math.round(task.x);
      sp.y = Math.round(task.y);
      sp.zIndex = task.zIndex;
      if (task.isHair && this.useHairDyeFilter && this.activeDyeFilter) {
        sp.filters = [this.activeDyeFilter];
      }
      this.avatarLayer.addChild(sp);
      renderedCount++;
    }

    if (renderedCount === 0) {
      this.avatarLayer.addChild(this.fallbackGraphics);
    }

    if (chairTexture) {
      const csp = new Sprite(chairTexture);
      csp.x = Math.round(-chairOrigin.x);
      csp.y = Math.round(-chairOrigin.y);
      if (chairInFront) {
        this.chairFrontLayer.addChild(csp);
      } else {
        this.chairBehindLayer.addChild(csp);
      }
    }
  }

  private clearLayerSprites(layer: Container): void {
    const removed = layer.removeChildren();
    for (const child of removed) {
      if (child !== this.fallbackGraphics) {
        child.destroy({ texture: false, textureSource: false });
      }
    }
  }

  getResolvedHairId(): number {
    return this.resolvedHairId;
  }

  getActiveChairOriginY(): number {
    return this.chairBundle?.data.frames?.[0]?.origin?.y ?? 0;
  }

  destroy(): void {
    this.loadVersion++;
    this.renderVersion++;
    this.clearAfterimage();
    this.root.destroy({ children: true, texture: false, textureSource: false });
  }
}
