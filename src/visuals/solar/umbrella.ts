import { Graphics } from 'pixi.js';
import type { Viewport } from '../../engine/contracts.ts';
import { seededRandom } from '../galaxy/galaxy.ts';
import { easedRange, type solarLayout } from './eclipse.ts';

const starColors = [0xa6c8ff, 0xc2d5ff, 0xe6efff, 0x98abf6] as const;
const tilt = 7 * Math.PI / 180;
const cosTilt = Math.cos(tilt);
const sinTilt = Math.sin(tilt);

function umbrellaShape(sun: ReturnType<typeof solarLayout>, q: number, mobile: boolean, closing: number) {
  const radius = sun.radius;
  const lift = easedRange(q, .10, .32) * (1 - easedRange(closing, .62, 1));
  const rightOpen = easedRange(q, .21, .62) * (1 - easedRange(closing, 0, .68));
  const leftOpen = easedRange(q, .32, .70) * (1 - easedRange(closing, .10, .76));
  const open = (rightOpen + leftOpen) * .5;
  const flex = easedRange(q, .61, .68) * (1 - easedRange(q, .68, .82));
  const span = radius * (mobile ? 1.54 : 1.49);
  return {
    x: sun.x + radius * (.03 + .045 * lift),
    y: sun.y - radius * (2.54 + .24 * lift),
    left: span * (.09 + .91 * leftOpen + .032 * flex),
    right: span * (.09 + .91 * rightOpen + .032 * flex),
    depth: radius * (1.02 - .23 * open - .074 * flex),
    stem: radius * (.60 + .63 * lift),
    hook: radius * .14 * lift,
    lift, leftOpen, rightOpen, open, flex, radius,
    foldLight: .82 * easedRange(closing, 0, .43),
    handleFade: 1 - easedRange(closing, .58, 1),
  };
}
type Umbrella = ReturnType<typeof umbrellaShape>;

function rotate(shape: Umbrella, x: number, y: number) {
  return {
    x: shape.x + x * cosTilt - y * sinTilt,
    y: shape.y + x * sinTilt + y * cosTilt,
  };
}

function canopyX(shape: Umbrella, u: number) {
  return u * (u < 0 ? shape.left : shape.right);
}

function crown(shape: Umbrella, u: number) {
  return rotate(shape, canopyX(shape, u), shape.depth * (.80 * u ** 2 + .20 * u ** 4));
}

function hem(shape: Umbrella, u: number) {
  const scallop = Math.sin(2 * Math.PI * (u + 1)) ** 2;
  return rotate(shape, canopyX(shape, u), shape.depth - shape.radius * .12 * scallop);
}

function contactAt(shape: Umbrella, x: number, edge: number) {
  // Once a side can catch rain, the crown on that side is monotonic in screen x.
  let start = Math.min(0, edge);
  let end = Math.max(0, edge);
  for (let step = 0; step < 10; step++) {
    const middle = (start + end) / 2;
    if (crown(shape, middle).x < x) start = middle;
    else end = middle;
  }
  return (start + end) / 2;
}

function star(view: Graphics, x: number, y: number, radius: number, color: number, alpha: number) {
  if (alpha > .006) view.circle(x, y, radius).fill({ color, alpha });
}

export function createUmbrella() {
  const view = new Graphics({ eventMode: 'none', blendMode: 'add' });
  const rainView = new Graphics({ eventMode: 'none', blendMode: 'add' });
  const random = seededRandom(20261124);
  const drops = Array.from({ length: 116 }, () => ({
    lane: random() * 2 - 1, rate: .40 + random() * .32, phase: random(),
    opacity: .33 + random() * .62, size: .64 + random() * .65, hue: random(),
  }));
  const lights = Array.from({ length: 64 }, () => ({
    offset: (random() - .5) * .95,
    size: .46 + random() * .78, shine: .25 + random() * .69,
    color: starColors[Math.floor(random() * starColors.length)]!,
  }));
  let lastCanopy: Umbrella | undefined;
  let lastMobile: boolean | undefined;
  let lastLight: number | undefined;

  function drawCanopy(shape: Umbrella, light: number, mobile: boolean) {
    if (lastLight === light && (light === 0 || (
      lastCanopy?.x === shape.x && lastCanopy.y === shape.y && lastCanopy.radius === shape.radius
      && lastCanopy.rightOpen === shape.rightOpen && lastCanopy.leftOpen === shape.leftOpen
      && lastCanopy.flex === shape.flex && lastCanopy.lift === shape.lift
      && lastCanopy.foldLight === shape.foldLight && lastMobile === mobile
    ))) return;
    lastCanopy = shape;
    lastLight = light;
    lastMobile = mobile;
    view.clear();
    if (light < .006) return;

    const pointScale = mobile ? .90 : 1;
    function drawOutline(curve: typeof crown, count: number, strength: number, size: number, offset: number) {
      for (let i = 1; i < count; i++) {
        const point = lights[(i + offset) % lights.length]!;
        const u = (i + point.offset) / count * 2 - 1;
        const side = u < 0 ? shape.leftOpen : shape.rightOpen;
        const revealed = Math.max(shape.foldLight, easedRange(side, .04 + .18 * (1 - point.shine), .61));
        const position = curve(shape, u);
        star(view, position.x, position.y,
          point.size * size * pointScale, point.color, light * strength * point.shine * revealed);
      }
    }
    drawOutline(crown, mobile ? 39 : 57, .95, 1.10, 0);
    drawOutline(hem, mobile ? 33 : 47, .76, .99, 25);

    const handleLight = easedRange(shape.lift, 0, .48);
    const count = mobile ? 18 : 27;
    const hookLength = shape.hook * Math.PI;
    for (let i = 1; i <= count; i++) {
      const point = lights[i + 13]!;
      const p = Math.min(1, (i + point.offset) / count);
      const distance = p * (shape.stem + hookLength);
      const angle = shape.hook > 0 ? Math.max(0, distance - shape.stem) / shape.hook : 0;
      const position = rotate(shape, shape.hook * (1 - Math.cos(angle)),
        Math.min(distance, shape.stem) + shape.hook * Math.sin(angle));
      star(view, position.x, position.y, point.size * .89 * pointScale, point.color,
        shape.handleFade * handleLight * point.shine * (.86 - .20 * p));
    }

    for (const edge of [-1, 1]) {
      const side = edge < 0 ? shape.leftOpen : shape.rightOpen;
      const tip = crown(shape, edge);
      star(view, tip.x, tip.y,
        1.24 * pointScale, 0xd4e6ff, light * .70 * easedRange(side, .04, .7));
    }
    star(view, shape.x, shape.y, 1.48 * pointScale, 0xe5efff, light * .84);
  }

  function drawRain(shape: Umbrella, light: number, reach: number, time: number, viewport: Viewport, draining: number) {
    rainView.clear();
    let diverted = 0;
    let dripping = 0;
    if (light < .006) return { diverted, dripping };
    const count = viewport.mobile ? 58 : drops.length;
    const spread = Math.min(viewport.width * .47, shape.radius * 6.4);
    const leftTip = crown(shape, -1);
    const rightTip = crown(shape, 1);
    for (let i = 0; i < count; i++) {
      const drop = drops[i]!;
      const cycle = drop.phase + time * drop.rate;
      const p = cycle - Math.floor(cycle);
      const rainFront = easedRange(p, draining * 1.2, draining * 1.2 + .045 + draining * .08);
      const opacity = light * drop.opacity * rainFront
        * (1 - easedRange(p, .91, 1)) * (1 - easedRange(p, reach - .14, reach));
      const y = p * (viewport.height + 40) - 20;
      const laneX = shape.x + drop.lane * spread;
      const edge = drop.lane < 0 ? -1 : 1;
      const side = edge < 0 ? shape.leftOpen : shape.rightOpen;
      const tip = edge < 0 ? leftTip : rightTip;
      const across = (laneX - shape.x) / (tip.x - shape.x);
      const diversion = easedRange(side, .18, .88) * (1 - easedRange(across, .94, 1));
      const contactU = diversion > 0 ? contactAt(shape, laneX, edge) : edge;
      const contact = crown(shape, contactU).y;
      const slideEnd = contact + shape.radius * (.17 + .49 * (1 - Math.abs(contactU)));
      if (diversion > .9) diverted++;
      if (opacity <= .006) continue;

      for (let tail = 3; tail >= 0; tail--) {
        const yy = y - tail * (drop.size * 2.1 + 1.6);
        let px = laneX - Math.min(0, yy - contact) * .092;
        let py = yy;
        let impact = 1;
        if (diversion > 0 && yy >= contact) {
          const travel = easedRange(yy, contact, slideEnd);
          const runoffU = contactU + (edge - contactU) * travel;
          const spill = Math.max(0, yy - slideEnd);
          const runoff = crown(shape, runoffU);
          const runoffX = runoff.x + edge * Math.min(shape.radius * .22, spill * .12);
          px += (runoffX - px) * diversion;
          py += (runoff.y + spill - py) * diversion;
          const tipLight = easedRange(travel, .73, 1) * (1 - easedRange(spill, 0, 10));
          impact += tipLight * .65;
          if (tail === 0 && diversion > .9 && opacity > .05 && spill > 0 && spill < 12) {
            dripping++;
            star(rainView, px + edge * spill * .19, py - spill * .28, .59, 0xd2e5ff,
              opacity * .92 * (1 - spill / 12));
          }
        }
        star(rainView, px, py, drop.size * (1 - tail * .145),
          drop.hue > .68 ? 0xb9c9fa : 0x9fc6ff, opacity * impact * (1 - tail * .25));
      }
    }
    const lastDrop = easedRange(draining, .39, .58) * (1 - easedRange(draining, .83, 1));
    if (lastDrop > .006) {
      const fall = Math.max(0, (draining - .44) / .56);
      star(rainView, rightTip.x + fall * shape.radius * .13,
        rightTip.y + fall ** 2 * shape.radius * .77, 1, 0xb9dcff, lastDrop * .71);
      dripping++;
    }
    return { diverted, dripping };
  }

  return {
    view, rainView,
    update(sun: ReturnType<typeof solarLayout>, q: number, time: number, viewport: Viewport, draining = 0, closing = 0) {
      const rain = easedRange(q, .02, .37) * (1 - draining);
      const canopyLight = easedRange(q, .10, .31) * (1 - easedRange(closing, .58, 1));
      const shape = umbrellaShape(sun, q, viewport.mobile, closing);
      const reach = 1.14 * easedRange(q, .02, .35);
      const runoff = drawRain(shape, rain, reach, time, viewport, draining);
      drawCanopy(shape, canopyLight, viewport.mobile);
      return {
        ...runoff, open: shape.open, canopyLight, rain,
        handleLift: shape.lift, leftOpen: shape.leftOpen, rightOpen: shape.rightOpen, rimFlex: shape.flex,
        tipHeightDifference: crown(shape, 1).y - crown(shape, -1).y,
        handleBottom: shape.y + shape.stem * cosTilt + shape.hook * (1 + sinTilt),
      };
    },
  };
}
