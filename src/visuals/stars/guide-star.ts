import { FillGradient, Graphics } from 'pixi.js';
import type { Viewport } from '../../engine/contracts.ts';

export function guideStarLayout({ width, height, mobile }: Viewport) {
  return { x: width * (mobile ? .76 : .70), y: height * (mobile ? .33 : .25), scale: mobile ? .85 : 1 };
}

export function guideStarOpacity(look: number, time: number): number {
  return .72 + .22 * look + .06 * Math.sin(time * .90);
}

export function createGuideStar() {
  const halo = new FillGradient({
    type: 'radial', center: { x: .5, y: .5 }, outerCenter: { x: .5, y: .5 },
    innerRadius: 0, outerRadius: .5, textureSize: 64,
    colorStops: [
      { offset: 0, color: '#c8deffbd' },
      { offset: .18, color: '#a9caff66' },
      { offset: .48, color: '#8eb5ed20' },
      { offset: 1, color: '#739fdb00' },
    ],
  });
  const view = new Graphics({ eventMode: 'none', visible: false })
    .rect(-12, -12, 24, 24).fill(halo)
    .poly([0, -7, .6, -.8, 5, 0, .6, .8, 0, 7, -.6, .8, -5, 0, -.6, -.8]).fill(0x789bc5)
    .circle(0, 0, 1.45).fill(0xe5eeff);
  return { view, dispose() { halo.destroy(); } };
}
