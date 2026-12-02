import { Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import { assetLoader } from './AssetLoader';

const uiTexCache = new Map<string, Texture>();
let warmStarted = false;

export function prewarmUiAtlas(): void {
  if (warmStarted) return;
  const atlas = assetLoader.getUiAtlas();
  if (!atlas) return;
  warmStarted = true;

  const files = new Set<string>();
  for (const frame of Object.values(atlas.chatBalloon ?? {})) {
    if (frame?.file) files.add(frame.file);
  }
  for (const frame of Object.values(atlas.nameTag ?? {})) {
    if (frame?.file) files.add(frame.file);
  }
  for (const file of files) {
    void assetLoader.loadTexture(file).then((tex) => {
      if (tex && !tex.destroyed) {
        uiTexCache.set(file, tex);
      }
    });
  }
}

function getTex(file?: string): Texture | null {
  if (!file) return null;
  const t = uiTexCache.get(file);
  return t && !t.destroyed ? t : null;
}

/**
 * Builds an authentic GMS v83 9-slice pixel ChatBalloon anchored with its bottom
 * pointer tip at (0, 0), falling back cleanly to crisp Graphics when textures aren't cached yet.
 */
export function buildPixelChatBalloon(text: string, maxWidth = 176): Container {
  prewarmUiAtlas();
  const root = new Container();

  const label = new Text({
    text,
    style: new TextStyle({
      fontFamily: 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
      fontSize: 12,
      fill: '#1e2430',
      wordWrap: true,
      wordWrapWidth: maxWidth,
      align: 'center',
    }),
  });

  const atlas = assetLoader.getUiAtlas();
  const cb = atlas?.chatBalloon;
  const tNw = getTex(cb?.nw.file);
  const tN = getTex(cb?.n.file);
  const tNe = getTex(cb?.ne.file);
  const tW = getTex(cb?.w.file);
  const tC = getTex(cb?.c.file);
  const tE = getTex(cb?.e.file);
  const tSw = getTex(cb?.sw.file);
  const tS = getTex(cb?.s.file);
  const tSe = getTex(cb?.se.file);
  const tArrow = getTex(cb?.arrow.file);

  if (tNw && tN && tNe && tW && tC && tE && tSw && tS && tSe && tArrow) {
    const bw = tNw.width;
    const bh = tNw.height;
    const innerW = Math.max(36, Math.ceil(label.width + 10));
    const innerH = Math.max(14, Math.ceil(label.height + 4));
    const totalW = bw + innerW + tNe.width;
    const totalH = bh + innerH + tSw.height;
    const leftX = -Math.round(totalW / 2);
    const arrowH = tArrow.height;
    const topY = -arrowH + 2 - totalH;

    const nw = new Sprite(tNw);
    nw.x = leftX;
    nw.y = topY;

    const n = new Sprite(tN);
    n.x = leftX + bw;
    n.y = topY;
    n.width = innerW;
    n.height = bh;

    const ne = new Sprite(tNe);
    ne.x = leftX + bw + innerW;
    ne.y = topY;

    const w = new Sprite(tW);
    w.x = leftX;
    w.y = topY + bh;
    w.height = innerH;

    const c = new Sprite(tC);
    c.x = leftX + bw;
    c.y = topY + bh;
    c.width = innerW;
    c.height = innerH;

    const e = new Sprite(tE);
    e.x = leftX + bw + innerW;
    e.y = topY + bh;
    e.height = innerH;

    const sw = new Sprite(tSw);
    sw.x = leftX;
    sw.y = topY + bh + innerH;

    const s = new Sprite(tS);
    s.x = leftX + bw;
    s.y = topY + bh + innerH;
    s.width = innerW;

    const se = new Sprite(tSe);
    se.x = leftX + bw + innerW;
    se.y = topY + bh + innerH;

    const arrow = new Sprite(tArrow);
    arrow.x = -Math.round(tArrow.width / 2);
    arrow.y = topY + bh + innerH + tSw.height - 2;

    label.anchor.set(0.5, 0.5);
    label.x = 0;
    label.y = Math.round(topY + bh + innerH / 2);

    root.addChild(c, n, s, w, e, nw, ne, sw, se, arrow, label);
    return root;
  }

  label.anchor.set(0.5, 1);
  const w = Math.max(48, label.width + 18);
  const h = label.height + 12;
  const bg = new Graphics();
  bg.roundRect(-w / 2, -h - 7, w, h, 7)
    .fill({ color: 0xffffff, alpha: 0.94 })
    .stroke({ color: 0x3b4859, width: 1.5 });
  bg.moveTo(-5, -7).lineTo(0, -1).lineTo(5, -7).fill({ color: 0xffffff, alpha: 0.94 });
  label.y = -13;
  root.addChild(bg, label);
  return root;
}

/**
 * Builds an authentic GMS v83 3-slice pixel nameplate for the player,
 * or a high-contrast dark pill nameplate for town bots.
 */
export function buildPixelNameTag(name: string, isBot = false): Container {
  prewarmUiAtlas();
  const root = new Container();

  const label = new Text({
    text: name,
    style: new TextStyle({
      fontFamily: 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
      fontSize: 12,
      fontWeight: '600',
      fill: isBot ? '#f3f7ff' : '#ffffff',
      ...(isBot ? {} : { stroke: { color: '#1e293b', width: 2 } }),
    }),
  });

  const nt = assetLoader.getUiAtlas()?.nameTag;
  const tW = getTex(nt?.w.file);
  const tC = getTex(nt?.c.file);
  const tE = getTex(nt?.e.file);

  if (!isBot && tW && tC && tE) {
    const innerW = Math.max(24, Math.ceil(label.width + 8));
    const totalW = tW.width + innerW + tE.width;
    const leftX = -Math.round(totalW / 2);

    const wSp = new Sprite(tW);
    wSp.x = leftX;
    wSp.y = 0;

    const cSp = new Sprite(tC);
    cSp.x = leftX + tW.width;
    cSp.y = 0;
    cSp.width = innerW;
    cSp.height = tW.height;

    const eSp = new Sprite(tE);
    eSp.x = leftX + tW.width + innerW;
    eSp.y = 0;

    label.anchor.set(0.5, 0.5);
    label.x = 0;
    label.y = Math.round(tW.height / 2);

    root.addChild(wSp, cSp, eSp, label);
    return root;
  }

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
  if (!isBot) {
    bg.stroke({ color: 0xfacc15, width: 1.2, alpha: 0.85 });
  }
  label.y = padY;
  root.addChild(bg, label);
  return root;
}
