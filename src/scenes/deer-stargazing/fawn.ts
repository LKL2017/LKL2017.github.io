import { AlphaFilter, Container, Graphics } from 'pixi.js';

type Cubic = readonly [number, number, number, number, number, number];

// Each row continues the same outline from the withers to the near foreleg.
const restingProfile: readonly Cubic[] = [
  [20, -69, 23, -84, 28, -91], // nape
  [30, -95, 33, -99, 37, -99], // crown
  [41, -99, 43, -95, 45, -93], // brow
  [49, -90, 53, -89, 55, -89], // bridge of the nose
  [57, -89, 58, -87, 57, -85], // nose
  [56, -83, 52, -83, 49, -83], // lip
  [44, -83, 43, -77, 38, -79], // jaw
  [34, -80, 33, -73, 30, -66], // throat
  [29, -60, 25, -54, 24, -49], // chest
];

const raisedProfile: readonly Cubic[] = [
  [18, -70, 20, -87, 24, -94],
  [25, -98, 27, -104, 31, -106],
  [35, -108, 38, -107, 41, -106],
  [44, -105, 48, -107, 51, -108],
  [53, -109, 55, -109, 55, -106],
  [55, -104, 52, -102, 49, -100],
  [45, -97, 44, -90, 39, -89],
  [35, -89, 34, -76, 31, -68],
  [30, -61, 26, -55, 24, -49],
];

const silhouette = 0x04070c;
const hoofX = { nearFore: 22, farFore: 7, nearHind: -41, farHind: -26 };

export function createFawn() {
  const view = new Container({ eventMode: 'none' });
  const farLegs = new Graphics();
  const ears = new Graphics();
  const body = new Graphics();
  const fade = new AlphaFilter({ alpha: 1, resolution: 'inherit' });
  view.addChild(farLegs, ears, body);

  let nearForeY = 0;
  let nearHindY = 0;
  let lastLook = NaN;
  let lastTime = NaN;
  let lastEarTurn = NaN;

  function setFooting(groundAt: (x: number) => number) {
    // Let the grass cover the base of each hoof at its own point on the slope.
    nearForeY = groundAt(hoofX.nearFore) + 1.5;
    nearHindY = groundAt(hoofX.nearHind) + 1.5;
    const farForeY = groundAt(hoofX.farFore) + 1.5;
    const farHindY = groundAt(hoofX.farHind) + 1.5;
    lastLook = NaN;

    farLegs.clear()
      .moveTo(5, -53).bezierCurveTo(8, -56, 16, -53, 15, -48)
      .bezierCurveTo(13, -39, 11, -34, 10, -27)
      .quadraticCurveTo(9, -17, 8, farForeY - 5)
      .quadraticCurveTo(8, farForeY - 3, 10, farForeY - 1)
      .lineTo(10, farForeY).lineTo(4, farForeY)
      .quadraticCurveTo(3, farForeY - 4, 4, farForeY - 7)
      .bezierCurveTo(4, -18, 5, -27, 5, -33)
      .quadraticCurveTo(4, -41, 5, -53).closePath().fill(silhouette)
      .moveTo(-37, -56).bezierCurveTo(-32, -59, -23, -56, -22, -51)
      .bezierCurveTo(-19, -45, -25, -37, -31, -29)
      .quadraticCurveTo(-33, -26, -32, -23)
      .quadraticCurveTo(-30, -14, -26, farHindY - 5)
      .quadraticCurveTo(-26, farHindY - 3, -23, farHindY - 1)
      .lineTo(-23, farHindY).lineTo(-29, farHindY)
      .quadraticCurveTo(-30, farHindY - 3, -31, farHindY - 7)
      .quadraticCurveTo(-34, -17, -37, -25)
      .quadraticCurveTo(-38, -28, -35, -33)
      .quadraticCurveTo(-31, -42, -37, -56).closePath().fill(silhouette);
  }

  function drawProfile(look: number, time: number, earTurn: number) {
    const breath = Math.sin(time * Math.PI / 3);
    const earSway = .44 * Math.sin(time * .74);
    const earRootX = 30 - 5 * look;
    const earRootY = -93 - 7 * look;
    const nearTipX = earRootX - 16 - 2 * look + 2.5 * earTurn;
    const nearTipY = earRootY - 9 + 2 * look + earSway - 6 * earTurn;
    ears.clear()
      .moveTo(earRootX + 5, earRootY + 3)
      .bezierCurveTo(earRootX + 4, earRootY - 3, earRootX + 5, earRootY - 9, earRootX + 9, earRootY - 13)
      .quadraticCurveTo(earRootX + 11, earRootY - 15, earRootX + 12, earRootY - 12)
      .bezierCurveTo(earRootX + 14, earRootY - 8, earRootX + 12, earRootY - 2, earRootX + 10, earRootY + 2)
      .closePath().fill(silhouette)
      .moveTo(earRootX + 3, earRootY + 4)
      .bezierCurveTo(earRootX - 3, earRootY + 3, nearTipX + 5, nearTipY + 9, nearTipX, nearTipY + 2)
      .quadraticCurveTo(nearTipX - 2, nearTipY - 1, nearTipX + 1, nearTipY - 1)
      .bezierCurveTo(nearTipX + 8, nearTipY - 3, earRootX - 5, earRootY - 7, earRootX, earRootY - 2)
      .quadraticCurveTo(earRootX + 2, earRootY, earRootX + 3, earRootY + 4)
      .closePath().fill(silhouette);

    body.clear().moveTo(-48, -62)
      .bezierCurveTo(-45, -69, -35, -71, -27, -69)
      .bezierCurveTo(-15, -66, -1, -65, 10, -66)
      .quadraticCurveTo(14, -66, 17, -68);
    for (const [index, from] of restingProfile.entries()) {
      const to = raisedProfile[index]!;
      body.bezierCurveTo(
        from[0] + (to[0] - from[0]) * look, from[1] + (to[1] - from[1]) * look,
        from[2] + (to[2] - from[2]) * look, from[3] + (to[3] - from[3]) * look,
        from[4] + (to[4] - from[4]) * look, from[5] + (to[5] - from[5]) * look,
      );
    }

    body.bezierCurveTo(24, -43, 22, -37, 22, -31)
      .quadraticCurveTo(22, -28, 21, -25)
      .bezierCurveTo(21, -19, 20, -12, 21, nearForeY - 7)
      .quadraticCurveTo(21, nearForeY - 4, 24, nearForeY - 2)
      .lineTo(25, nearForeY).lineTo(18, nearForeY)
      .quadraticCurveTo(16, nearForeY - 3, 16, nearForeY - 7)
      .bezierCurveTo(16, -14, 16, -22, 16, -29)
      .quadraticCurveTo(16, -38, 13, -44)
      .bezierCurveTo(5, -42 + .63 * breath, -6, -44 + .52 * breath, -14, -48 + .30 * breath)
      .quadraticCurveTo(-21, -51, -27, -48)
      .bezierCurveTo(-29, -41, -35, -36, -42, -30)
      .quadraticCurveTo(-45, -27, -44, -24)
      .bezierCurveTo(-42, -19, -41, -12, -39, nearHindY - 7)
      .quadraticCurveTo(-39, nearHindY - 4, -36, nearHindY - 2)
      .lineTo(-35, nearHindY).lineTo(-43, nearHindY)
      .quadraticCurveTo(-45, nearHindY - 4, -45, nearHindY - 8)
      .bezierCurveTo(-46, -15, -48, -21, -50, -26)
      .quadraticCurveTo(-52, -29, -49, -33)
      .quadraticCurveTo(-44, -40, -47, -46)
      .quadraticCurveTo(-51, -51, -49, -56)
      .quadraticCurveTo(-52, -55, -55, -55)
      .quadraticCurveTo(-51, -59, -48, -62)
      .closePath().fill(silhouette);
  }

  return {
    view, setFooting,
    update(look: number, time: number, opacity: number, earTurn: number) {
      view.visible = opacity > 0;
      // Fade the assembled silhouette so its overlapping contours keep a uniform fill.
      const fading = opacity > 0 && opacity < 1;
      if (fading !== Boolean(view.filters?.length)) view.filters = fading ? [fade] : null;
      if (!view.visible) return;
      if (fading) fade.alpha = opacity;
      if (look === lastLook && time === lastTime && earTurn === lastEarTurn) return;

      drawProfile(look, time, earTurn);
      lastLook = look;
      lastTime = time;
      lastEarTurn = earTurn;
    },
    dispose() { fade.destroy(); },
  };
}
