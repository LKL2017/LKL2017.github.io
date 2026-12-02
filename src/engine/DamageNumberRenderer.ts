import { Container, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import type { EffectSpriteFrame } from '../types/assets';
import { assetLoader } from './AssetLoader';

function getLoadedTexture(file: string): Texture | null {
  // Trigger async load if not yet in cache; returns synchronously if prewarmed
  let syncTex: Texture | null = null;
  const maybePromise = assetLoader.loadTexture(file);
  void maybePromise.then((tex) => {
    syncTex = tex;
  });
  return syncTex;
}

/**
 * Preloads all GMS v83 damage digit sprites, crit badge, and hit sparks into memory
 * so the very first hit renders authentic pixel digits immediately.
 */
export function prewarmBasicEffects(): void {
  const effects = assetLoader.getBasicEffects();
  if (!effects) return;
  const urls: string[] = [];
  for (const arr of [
    effects.digits.noRed0,
    effects.digits.noRed1,
    effects.digits.noCri0,
    effects.digits.noCri1,
  ]) {
    for (const f of arr ?? []) {
      if (f?.file) urls.push(f.file);
    }
  }
  if (effects.critBadge?.file) urls.push(effects.critBadge.file);
  for (const frames of Object.values(effects.hitSparks ?? {})) {
    for (const f of frames) {
      if (f?.file) urls.push(f.file);
    }
  }
  for (const url of urls) {
    void assetLoader.loadTexture(url);
  }
}

/**
 * Builds an authentic MapleStory 079 pixel-art damage popup container from
 * BasicEff.img/NoRed0+1 or NoCri0+1+effect, falling back to styled Text if
 * textures are still warming up.
 */
export function createDamagePopupNode(
  amount: number,
  isCrit: boolean,
  textureMap?: Map<string, Texture>,
): Container {
  const container = new Container();
  const effects = assetLoader.getBasicEffects();
  const str = String(Math.max(0, Math.round(amount)));

  if (effects && textureMap) {
    const leadSet = isCrit ? effects.digits.noCri1 : effects.digits.noRed1;
    const tailSet = isCrit ? effects.digits.noCri0 : effects.digits.noRed0;

    const glyphs: { tex: Texture; frame: EffectSpriteFrame }[] = [];
    let allReady = true;
    for (let i = 0; i < str.length; i++) {
      const d = Number(str[i]);
      const frame = (i === 0 ? leadSet : tailSet)?.[d];
      const tex = frame ? textureMap.get(frame.file) : undefined;
      if (!frame || !tex || tex.destroyed) {
        allReady = false;
        break;
      }
      glyphs.push({ tex, frame });
    }

    if (allReady && glyphs.length > 0) {
      const kerning = -3;
      let cursorX = 0;
      const placements: { tex: Texture; x: number; y: number }[] = [];

      for (let i = 0; i < glyphs.length; i++) {
        const { tex, frame } = glyphs[i];
        const w = frame.width ?? tex.width;
        const h = frame.height ?? tex.height;
        const waveY = i % 2 === 0 ? 0 : -2;
        placements.push({
          tex,
          x: cursorX,
          y: -h / 2 + waveY,
        });
        cursorX += Math.max(12, w + kerning);
      }

      const totalW = cursorX - kerning;
      const offsetX = -totalW / 2;

      if (isCrit && effects.critBadge) {
        const badgeTex = textureMap.get(effects.critBadge.file);
        if (badgeTex && !badgeTex.destroyed) {
          const badge = new Sprite(badgeTex);
          badge.x = Math.round(offsetX - (badgeTex.width * 0.45));
          badge.y = Math.round(-badgeTex.height * 0.65);
          container.addChild(badge);
        }
      }

      for (const p of placements) {
        const sp = new Sprite(p.tex);
        sp.x = Math.round(offsetX + p.x);
        sp.y = Math.round(p.y);
        container.addChild(sp);
      }
      return container;
    }
  }

  // Trigger warm-up if cache wasn't populated yet
  if (effects) {
    void getLoadedTexture(effects.digits.noRed1[0]?.file ?? '');
  }

  const label = new Text({
    text: isCrit ? `★${str}` : str,
    style: new TextStyle({
      fontFamily: 'Impact, "Arial Black", system-ui, sans-serif',
      fontSize: isCrit ? 24 : 19,
      fontWeight: '900',
      fill: isCrit ? '#ff4d2e' : '#ff9f1c',
      stroke: { color: '#3b1500', width: 4 },
    }),
  });
  label.anchor.set(0.5);
  container.addChild(label);
  return container;
}
