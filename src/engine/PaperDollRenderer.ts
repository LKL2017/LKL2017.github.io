import { ColorMatrixFilter, Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import { assetLoader, resolveRelativeToJson } from './AssetLoader';
import type {
  ActionFrame,
  ChairMetaData,
  ItemMetaData,
  SkinData,
  SpritePartFrame,
  Vec2,
} from '../types/assets';
import type { AvatarAppearance, CharacterPose, FaceExpression, HairColorKey } from '../types/game';
import { HAIR_COLORS } from '../types/game';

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

function createHairDyeFilter(color: HairColorKey): ColorMatrixFilter | null {
  const rgb = HAIR_DYE_TINTS[color];
  if (!rgb) return null;
  const f = new ColorMatrixFilter();
  const [r, g, b] = rgb;
  // Boost luminance gently on black base hair then tint channels
  f.matrix = [
    r, 0, 0, 0, (r - 0.5) * 0.14,
    0, g, 0, 0, (g - 0.5) * 0.14,
    0, 0, b, 0, (b - 0.5) * 0.14,
    0, 0, 0, 1, 0,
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

function getItemFrames(meta: ItemMetaData, pose: string): ActionFrame[] {
  if (meta.frames?.[pose]?.length) return meta.frames[pose];
  if (meta.frameBooks?.[pose]?.frames?.length) return meta.frameBooks[pose].frames;
  if (pose === 'ladder' || pose === 'rope') {
    if (meta.frames?.backDefault?.length) return meta.frames.backDefault;
    if (meta.frameBooks?.backDefault?.frames?.length) return meta.frameBooks.backDefault.frames;
  }
  if (meta.frames?.default?.length) return meta.frames.default;
  if (meta.frameBooks?.default?.frames?.length) return meta.frameBooks.default.frames;
  if (meta.frames?.stand1?.length) return meta.frames.stand1;
  if (meta.frameBooks?.stand1?.frames?.length) return meta.frameBooks.stand1.frames;
  return [];
}

/**
 * Pure offline 60fps MapleStory v079/v83 Paper-Doll renderer.
 * Reused across: Main Player, Cash Shop / Salon Preview, and AI Nostalgia Bots.
 */
export class PaperDollRenderer {
  readonly root = new Container();
  private readonly avatarLayer = new Container();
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
  private dirtyRender = true;
  private isLoaded = false;

  constructor(initialAppearance: AvatarAppearance, displayName?: string) {
    this.appearance = {
      ...initialAppearance,
      equips: { ...initialAppearance.equips },
    };
    this.avatarLayer.sortableChildren = true;
    this.root.addChild(
      this.chairBehindLayer,
      this.avatarLayer,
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
    this.nameTagContainer.removeChildren();
    const label = new Text({
      text: name,
      style: new TextStyle({
        fontFamily: 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
        fontSize: 12,
        fontWeight: '600',
        fill: isBot ? '#f3f7ff' : '#fff8d6',
      }),
    });
    label.anchor.set(0.5, 0);

    const padX = 7;
    const padY = 2;
    const bg = new Graphics();
    bg.roundRect(
      -label.width / 2 - padX,
      0,
      label.width + padX * 2,
      label.height + padY * 2,
      4,
    ).fill({ color: isBot ? 0x101828 : 0x0b2239, alpha: 0.72 });

    label.y = padY;
    this.nameTagContainer.addChild(bg, label);
    this.nameTagContainer.y = 6;
  }

  showChatBubble(text: string, durationMs = 4500): void {
    this.chatBubbleContainer.removeChildren();
    this.chatBubbleRemainingMs = durationMs;

    const label = new Text({
      text,
      style: new TextStyle({
        fontFamily: 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
        fontSize: 12,
        fill: '#1e2430',
        wordWrap: true,
        wordWrapWidth: 168,
        align: 'center',
      }),
    });
    label.anchor.set(0.5, 1);

    const w = Math.max(48, label.width + 18);
    const h = label.height + 12;

    const bg = new Graphics();
    bg.roundRect(-w / 2, -h - 7, w, h, 7)
      .fill({ color: 0xffffff, alpha: 0.94 })
      .stroke({ color: 0x3b4859, width: 1.5 });
    // Little pointer triangle
    bg.moveTo(-5, -7).lineTo(0, -1).lineTo(5, -7).fill({ color: 0xffffff, alpha: 0.94 });

    label.y = -13;
    this.chatBubbleContainer.addChild(bg, label);
    this.chatBubbleContainer.y = -84;
  }

  clearChatBubble(): void {
    this.chatBubbleContainer.removeChildren();
    this.chatBubbleRemainingMs = 0;
  }

  setFacing(facing: -1 | 1): void {
    if (this.facing === facing) return;
    this.facing = facing;
    // Classic Maple sprites face LEFT by default (scale.x = 1 => left, -1 => right)
    const sx = facing === -1 ? 1 : -1;
    this.avatarLayer.scale.x = sx;
    this.chairBehindLayer.scale.x = sx;
    this.chairFrontLayer.scale.x = sx;
  }

  setPose(pose: CharacterPose): void {
    if (this.pose === pose) return;
    this.pose = pose;
    this.poseElapsedMs = 0;
    this.poseFrameIdx = 0;
    this.dirtyRender = true;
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
    const useNativeColorId =
      colorEntry && colorEntry.offset > 0 && assetLoader.hasHairId(targetColorHairId);

    const hairIdToLoad = useNativeColorId ? targetColorHairId : app.hairId;
    const shouldDye = !useNativeColorId && app.hairColor !== 'black';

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

    this.skinBundle = skinRes;
    this.chairBundle = chairRes;
    this.resolvedHairId = hairIdToLoad;
    this.useHairDyeFilter = shouldDye;
    this.activeDyeFilter = shouldDye ? createHairDyeFilter(app.hairColor) : null;

    this.itemBundles.clear();
    equipEntries.forEach(([slot], idx) => {
      const res = itemResults[idx];
      if (res) this.itemBundles.set(slot, res);
    });

    this.isLoaded = true;
    this.dirtyRender = true;
  }

  update(deltaMs: number): void {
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

    // Advance body pose animation
    const bodyFrames = this.getActiveBodyFrames();
    if (bodyFrames.length > 1) {
      const currentFrame = bodyFrames[this.poseFrameIdx % bodyFrames.length];
      const delay = Math.max(60, Math.abs(currentFrame?.delay ?? 200));
      this.poseElapsedMs += deltaMs;
      if (this.poseElapsedMs >= delay) {
        this.poseElapsedMs -= delay;
        this.poseFrameIdx = (this.poseFrameIdx + 1) % bodyFrames.length;
        this.dirtyRender = true;
      }
    }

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
    const bodyMap = getPartMap(bodyCore);
    const bodyNavel = bodyMap.navel ?? { x: 0, y: 0 };
    const bodyNeck = bodyMap.neck ?? { x: 0, y: -32 };

    // Anchor coordinate system:
    // Character feet sit at (0, 0) in local avatar coordinates.
    // Body sprite top-left is at (-bodyOrigin.x, -bodyOrigin.y)
    const navelWorld: Vec2 = {
      x: bodyNavel.x,
      y: bodyNavel.y,
    };
    const neckWorld: Vec2 = {
      x: bodyNeck.x,
      y: bodyNeck.y,
    };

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
    const headBrow = headMap.brow ?? { x: 0, y: -12 };

    const headBasePos: Vec2 = {
      x: neckWorld.x - headNeck.x,
      y: neckWorld.y - headNeck.y,
    };
    const browWorld: Vec2 = {
      x: headBasePos.x + headBrow.x,
      y: headBasePos.y + headBrow.y,
    };

    // Arm hand anchor (if present)
    const armPart = bodyParts.arm ?? bodyParts.armOverHair;
    const armMap = armPart ? getPartMap(armPart) : {};
    const armNavel = armMap.navel ?? bodyNavel;
    const armHand = armMap.hand ?? { x: -4, y: 4 };
    const handWorld: Vec2 = {
      x: navelWorld.x - armNavel.x + armHand.x,
      y: navelWorld.y - armNavel.y + armHand.y,
    };

    // Check if cap hides hairOverHead
    const capBundle = this.itemBundles.get('cap');
    const capVslots = capBundle?.data.vslots ?? '';
    const hideHairOverHead =
      Boolean(capBundle) &&
      capBundle?.data.id !== 1002186 &&
      (capVslots.includes('H1') || capVslots.includes('H2') || capVslots.includes('Cp'));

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
        }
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
            zIndex: assetLoader.getZOrder(part.z ?? 'body'),
            isHair: false,
          });
        }
      } else {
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
      const hairFrames = getItemFrames(hairBundle.data, isBackPose ? 'backDefault' : this.pose);
      const hairFrame = hairFrames[frameIdx % Math.max(1, hairFrames.length)] ?? hairFrames[0];
      for (const [partName, part] of Object.entries(getFrameParts(hairFrame))) {
        if (hideHairOverHead && (partName === 'hairOverHead' || part.z === 'hairOverHead')) {
          continue;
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
    };

    for (const [slot, bundle] of this.itemBundles.entries()) {
      if (slot === 'hair' || slot === 'face') continue;
      const frames = getItemFrames(bundle.data, this.pose);
      const frame = frames[frameIdx % Math.max(1, frames.length)] ?? frames[0];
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
    if (token !== this.loadVersion) return;

    // Commit to PixiJS display list
    this.avatarLayer.removeChildren();
    this.chairBehindLayer.removeChildren();
    this.chairFrontLayer.removeChildren();

    this.avatarLayer.x = this.pose === 'sit' ? bodyRelMove.x * (this.facing === -1 ? 1 : -1) : 0;
    this.avatarLayer.y = this.pose === 'sit' ? bodyRelMove.y : 0;

    let renderedCount = 0;
    drawTasks.forEach((task, i) => {
      const tex = textures[i];
      if (!tex) return;
      const sp = new Sprite(tex);
      sp.x = Math.round(task.x);
      sp.y = Math.round(task.y);
      sp.zIndex = task.zIndex;
      if (task.isHair && this.useHairDyeFilter && this.activeDyeFilter) {
        sp.filters = [this.activeDyeFilter];
      }
      this.avatarLayer.addChild(sp);
      renderedCount++;
    });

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

  getResolvedHairId(): number {
    return this.resolvedHairId;
  }

  destroy(): void {
    this.loadVersion++;
    this.root.destroy({ children: true });
  }
}
