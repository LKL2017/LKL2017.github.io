import { AlphaFilter, Container, Graphics } from 'pixi.js';

type Cubic = readonly [number, number, number, number, number, number];

// Pure hornless white-tailed fawn silhouette:
// Long slender legs (~55% of height), petite dipped back, slender curved neck,
// domed baby-deer forehead stepping down to a fine narrow muzzle, gentle gazing angle,
// large broad leaf-shaped ears, and a soft small deer tail.
// Each row continues the outline smoothly from the withers (13, -75) to the chest (20, -56).
const restingProfile: readonly Cubic[] = [
  [16, -79, 20, -90, 23, -97], // slender nape
  [25, -102, 29, -104, 33, -102], // domed crown
  [36, -100, 38, -97, 40, -95], // soft baby-deer brow
  [43, -94, 45.5, -93, 47.2, -92], // petite tapered muzzle bridge
  [48.5, -91, 48.4, -88.5, 46.8, -87.5], // soft rounded dainty nose
  [44.8, -86.5, 42.2, -86.5, 39.5, -86.8], // gentle lower lip
  [36.5, -87.2, 35, -86.2, 32.5, -86], // soft cheek & jaw
  [29.5, -84, 27, -75, 25, -67], // slim curving throat
  [24, -62, 22, -59, 20, -56], // petite chest
];

const raisedProfile: readonly Cubic[] = [
  [15, -80, 17, -93, 19, -102], // lifted slender nape
  [21, -107.5, 25, -110, 30, -109.2], // domed crown tilted gently upward
  [33.2, -108.5, 35.8, -106.5, 38, -106], // gentle forehead transition
  [41.2, -105.6, 44, -106, 46.2, -106], // petite graceful muzzle bridge
  [47.8, -106, 48, -103.5, 46.2, -102], // soft dainty nose tip
  [44.2, -100.8, 41.5, -100.2, 39, -99.6], // gentle lower lip
  [36, -98.8, 34, -96.2, 31, -95], // soft cheek & jaw
  [28.2, -93, 27, -79, 25, -69], // elongated slim throat
  [24, -63, 22, -59, 20, -56], // petite chest
];

const silhouette = 0x04070c;
const rimColor = 0xb8d7f8;
const hoofX = { nearFore: 18, farFore: 8, nearHind: -37, farHind: -26 };

export function createFawn() {
  const view = new Container({ eventMode: 'none' });
  const farLegs = new Graphics({ eventMode: 'none' });
  const ears = new Graphics({ eventMode: 'none' });
  const body = new Graphics({ eventMode: 'none' });
  const rim = new Graphics({ eventMode: 'none', blendMode: 'add' });
  const fade = new AlphaFilter({ alpha: 1, resolution: 'inherit' });
  view.addChild(farLegs, ears, body, rim);

  let nearForeY = 0;
  let nearHindY = 0;
  let lastLook = NaN;
  let lastTime = NaN;
  let lastEarTurn = NaN;

  function setFooting(groundAt: (x: number) => number) {
    // Let the grass cover the base of each dainty hoof at its exact point on the slope.
    nearForeY = groundAt(hoofX.nearFore) + 1.5;
    nearHindY = groundAt(hoofX.nearHind) + 1.5;
    const farForeY = groundAt(hoofX.farFore) + 1.5;
    const farHindY = groundAt(hoofX.farHind) + 1.5;
    lastLook = NaN;

    farLegs.clear()
      // Far foreleg: slender fawn cannon bone tapering to a dainty hoof.
      .moveTo(7, -58).bezierCurveTo(10, -60, 15, -57, 14, -52)
      .bezierCurveTo(13, -44, 11.5, -36, 11, -28)
      .quadraticCurveTo(10.5, -26, 10, -24)
      .quadraticCurveTo(9.5, -14, 9.2, farForeY - 5)
      .quadraticCurveTo(9.4, farForeY - 2.5, 11.2, farForeY - .8)
      .lineTo(11, farForeY).lineTo(6.8, farForeY)
      .quadraticCurveTo(6.2, farForeY - 3, 6.8, farForeY - 6)
      .bezierCurveTo(7.0, -16, 7.2, -25, 7.2, -31)
      .bezierCurveTo(6.8, -39, 6.2, -48, 7, -58).closePath().fill(silhouette)
      // Far hind leg: graceful thigh -> angled hock -> razor-slender lower leg.
      .moveTo(-34, -62).bezierCurveTo(-28, -64, -21, -61, -21, -55)
      .bezierCurveTo(-20, -48, -24, -40, -29, -33)
      .quadraticCurveTo(-31, -30, -30, -27)
      .quadraticCurveTo(-28, -16, -25.2, farHindY - 5)
      .quadraticCurveTo(-25, farHindY - 2.5, -23.2, farHindY - .8)
      .lineTo(-23.4, farHindY).lineTo(-27.6, farHindY)
      .quadraticCurveTo(-28.4, farHindY - 3, -28.4, farHindY - 6)
      .quadraticCurveTo(-31, -17, -33.6, -27)
      .quadraticCurveTo(-35, -31, -32.6, -36)
      .quadraticCurveTo(-30, -45, -34, -62).closePath().fill(silhouette);
  }

  function interp(index: number, look: number): Cubic {
    const from = restingProfile[index]!;
    const to = raisedProfile[index]!;
    return [
      from[0] + (to[0] - from[0]) * look, from[1] + (to[1] - from[1]) * look,
      from[2] + (to[2] - from[2]) * look, from[3] + (to[3] - from[3]) * look,
      from[4] + (to[4] - from[4]) * look, from[5] + (to[5] - from[5]) * look,
    ];
  }

  function drawProfile(look: number, time: number, earTurn: number) {
    const breath = Math.sin(time * Math.PI / 3);
    const earSway = .46 * Math.sin(time * .74);

    // Anchor willow-leaf fawn ears cleanly to the moving skull (full mid-bowl tapering to soft leaf points).
    const earRootX = 25.5 - 4.2 * look;
    const earRootY = -101 - 7.2 * look;
    // Near ear: graceful deer leaf opening back-and-upward (wide mid-bowl, softly tapered leaf tip).
    const nearTipX = earRootX - 18.5 - 1.5 * look + 2.8 * earTurn;
    const nearTipY = earRootY - 10.5 + 1.4 * look + earSway - 5.2 * earTurn;
    // Far ear: graceful deer leaf perked slightly forward-upward listening toward the star.
    const farBaseX = earRootX + 3.0;
    const farBaseY = earRootY + 1.0;
    const farTipX = farBaseX + 7.2 - .8 * look;
    const farTipY = farBaseY - 18.0 + .6 * earSway;

    ears.clear()
      // Far willow-leaf fawn ear (full bowl in middle, tapering gracefully to a soft leaf tip).
      .moveTo(farBaseX - 1.2, farBaseY + 2)
      .bezierCurveTo(farBaseX - 3.2, farBaseY - 5, farBaseX - .5, farTipY + 6, farTipX - 1.2, farTipY + 1.2)
      .quadraticCurveTo(farTipX + .5, farTipY - 1.2, farTipX + 1.8, farTipY + 1.5)
      .bezierCurveTo(farTipX + 4.4, farTipY + 7.2, farBaseX + 7.6, farBaseY - 4.5, farBaseX + 4.0, farBaseY + 3)
      .closePath().fill(silhouette)
      // Near willow-leaf fawn ear (expressive rounded lower bowl, graceful tapered leaf tip).
      .moveTo(earRootX + 1.8, earRootY + 2.8)
      .bezierCurveTo(earRootX - 5.5, earRootY + 4.2, nearTipX + 4.8, nearTipY + 9.2, nearTipX - .2, nearTipY + 2.0)
      .quadraticCurveTo(nearTipX - 2.0, nearTipY - .4, nearTipX + 1.5, nearTipY - 1.0)
      .bezierCurveTo(nearTipX + 9.2, nearTipY - 3.6, earRootX - 3.2, earRootY - 7.4, earRootX + .8, earRootY - 1.2)
      .quadraticCurveTo(earRootX + 2.2, earRootY + .5, earRootX + 1.8, earRootY + 2.8)
      .closePath().fill(silhouette);

    // Compact, graceful fawn torso with gentle saddle back, rounded rump, and dainty slender legs.
    body.clear()
      .moveTo(-42, -68)
      // Rounded fawn croup -> subtle delicate back dip -> sloping withers.
      .bezierCurveTo(-40, -75, -33, -78, -24, -76)
      .bezierCurveTo(-14, -73.5, -2, -73, 8, -74)
      .quadraticCurveTo(11, -74.5, 13, -75);

    for (let index = 0; index < restingProfile.length; index++) {
      const c = interp(index, look);
      body.bezierCurveTo(c[0], c[1], c[2], c[3], c[4], c[5]);
    }

    // Near foreleg: slender fawn shoulder -> delicate knee -> wafer-thin cannon bone -> dainty hoof.
    body
      .bezierCurveTo(21, -50, 20.5, -42, 20, -34)
      .quadraticCurveTo(20.6, -30, 19.6, -26)
      .bezierCurveTo(19.2, -18, 19.0, -11, 19.2, nearForeY - 6)
      .quadraticCurveTo(19.5, nearForeY - 3, 21.5, nearForeY - 1)
      .lineTo(21.4, nearForeY).lineTo(16.8, nearForeY)
      .quadraticCurveTo(16.0, nearForeY - 3, 16.5, nearForeY - 6.5)
      .bezierCurveTo(16.6, -15, 16.6, -24, 16.4, -31)
      .quadraticCurveTo(16.0, -40, 13.5, -48)
      // Slim fawn tuck-up belly breathing gently every 6 seconds.
      .bezierCurveTo(6, -49.5 + .62 * breath, -5, -51.5 + .50 * breath, -14, -55.5 + .28 * breath)
      .quadraticCurveTo(-20, -58, -25, -55)
      // Near hind leg: slender sculpted thigh -> crisp angled hock -> fine shin -> dainty hoof.
      .bezierCurveTo(-27, -47, -32, -41, -38, -34)
      .quadraticCurveTo(-40.5, -31, -39.5, -27)
      .bezierCurveTo(-38, -20, -37.2, -12, -35.8, nearHindY - 6)
      .quadraticCurveTo(-35.5, nearHindY - 3, -33.4, nearHindY - 1)
      .lineTo(-33.5, nearHindY).lineTo(-38.2, nearHindY)
      .quadraticCurveTo(-39.2, nearHindY - 3.5, -39.2, nearHindY - 7)
      .bezierCurveTo(-40.2, -16, -42.0, -23, -44.2, -29)
      .quadraticCurveTo(-46, -32.5, -43.2, -37)
      .bezierCurveTo(-39.5, -43, -41.5, -51, -43.5, -57)
      // Soft, petite leaf-shaped white-tailed fawn tail (perky droplet curve, never a stiff canine stub).
      .bezierCurveTo(-44.8, -59.5, -47.5, -61, -47.8, -64)
      .quadraticCurveTo(-48, -67.5, -44.2, -67.2)
      .quadraticCurveTo(-42.8, -67, -42, -68)
      .closePath().fill(silhouette);

    // Whisper-thin cold starlight rim strictly hugging the outer star-facing silhouette edges.
    const starPulse = .90 + .10 * Math.sin(time * .90);
    const rimStrength = (.17 + .15 * look) * starPulse;
    const brow = interp(2, look);
    const bridge = interp(3, look);
    const nose = interp(4, look);
    const throat = interp(7, look);
    const chest = interp(8, look);

    rim.clear();
    // 1. Subtle moonlight sheen along the soft back crest and shoulder.
    rim.moveTo(-36, -76.5)
      .bezierCurveTo(-31, -77.8, -24, -76, -24, -76)
      .bezierCurveTo(-14, -73.5, -2, -73, 8, -74)
      .quadraticCurveTo(11, -74.5, 13, -75)
      .stroke({ color: rimColor, alpha: rimStrength * .38, width: .72, cap: 'round' });

    // 2. Outer star-facing rim along the forehead stop, slender nose bridge, and dainty nose tip.
    rim.moveTo(brow[4], brow[5])
      .bezierCurveTo(bridge[0], bridge[1], bridge[2], bridge[3], bridge[4], bridge[5])
      .bezierCurveTo(nose[0], nose[1], nose[2], nose[3], nose[4], nose[5])
      .stroke({ color: rimColor, alpha: rimStrength * .92, width: .76, cap: 'round' });

    // 3. Outer star-facing curves of the two willow-leaf fawn ears.
    rim.moveTo(farTipX - .8, farTipY + .5)
      .quadraticCurveTo(farTipX + .5, farTipY - 1.2, farTipX + 1.8, farTipY + 1.5)
      .bezierCurveTo(farTipX + 4.2, farTipY + 6.8, farBaseX + 7.0, farBaseY - 5, farBaseX + 5.0, farBaseY - .5)
      .stroke({ color: rimColor, alpha: rimStrength * .82, width: .68, cap: 'round' });
    rim.moveTo(nearTipX + 1.2, nearTipY - .9)
      .bezierCurveTo(nearTipX + 9.2, nearTipY - 3.6, earRootX - 3.2, earRootY - 7.4, earRootX + .4, earRootY - 2.2)
      .stroke({ color: rimColor, alpha: rimStrength * .58, width: .66, cap: 'round' });

    // 4. Faint moonlight catch along the slim throat and chest.
    rim.moveTo(throat[4], throat[5])
      .bezierCurveTo(chest[0], chest[1], chest[2], chest[3], chest[4], chest[5])
      .stroke({ color: rimColor, alpha: rimStrength * .28, width: .68, cap: 'round' });
  }

  return {
    view, setFooting,
    update(look: number, time: number, opacity: number, earTurn: number) {
      view.visible = opacity > 0;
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
