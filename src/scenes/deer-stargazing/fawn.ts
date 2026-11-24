import { Container, Graphics } from 'pixi.js';

export function createFawn() {
  const view = new Container({ eventMode: 'none' });
  const coat = 0x080e17;
  const farSide = 0x101c27;
  const rim = { color: 0x91a5b5, alpha: .47, width: .85, cap: 'round' } as const;

  const farLegs = new Graphics()
    .moveTo(-34, -54).bezierCurveTo(-26, -54, -22, -48, -23, -42)
    .lineTo(-24, -33).lineTo(-26, -25).lineTo(-23, -6).lineTo(-19, -2)
    .lineTo(-27, -2).lineTo(-29, -7).lineTo(-33, -25).lineTo(-30, -38)
    .lineTo(-37, -47).closePath().fill(farSide)
    .moveTo(14, -54).quadraticCurveTo(25, -54, 24, -44)
    .lineTo(25, -27).lineTo(24, -8).lineTo(28, -2).lineTo(20, -2)
    .lineTo(19, -7).lineTo(20, -25).lineTo(16, -43).closePath().fill(farSide);

  const nearLegs = new Graphics()
    .moveTo(-44, -57).bezierCurveTo(-32, -61, -25, -54, -27, -46)
    .quadraticCurveTo(-29, -38, -38, -31).lineTo(-42, -27)
    .lineTo(-40, -6).lineTo(-36, 0).lineTo(-45, 0).lineTo(-46, -6)
    .lineTo(-48, -29).quadraticCurveTo(-43, -38, -45, -44)
    .quadraticCurveTo(-48, -51, -44, -57).closePath().fill(coat)
    .moveTo(9, -54).quadraticCurveTo(22, -56, 20, -45)
    .quadraticCurveTo(17, -35, 15, -27).lineTo(13, -7).lineTo(17, 0)
    .lineTo(8, 0).lineTo(7, -6).lineTo(9, -28).lineTo(8, -42)
    .closePath().fill(coat);

  const torso = new Graphics()
    .moveTo(-41, -61).bezierCurveTo(-46, -61, -49, -57, -54, -55)
    .quadraticCurveTo(-51, -49, -45, -53)
    .bezierCurveTo(-44, -45, -39, -42, -30, -43)
    .bezierCurveTo(-14, -48, -5, -39, 7, -42)
    .bezierCurveTo(18, -43, 24, -52, 22, -61)
    .bezierCurveTo(10, -66, 0, -61, -10, -62)
    .bezierCurveTo(-23, -65, -35, -66, -41, -61).closePath().fill(coat)
    .moveTo(-47, -57).bezierCurveTo(-34, -70, -20, -63, -8, -62)
    .quadraticCurveTo(6, -61, 15, -64).stroke(rim);
  const spots = [[-35, -57], [-28, -59], [-20, -58], [-12, -56], [-31, -53], [-23, -53], [-16, -51]];
  for (const [x, y] of spots) {
    torso.ellipse(x!, y!, 1.40, .68).fill({ color: 0x76919d, alpha: .28 });
  }

  const neck = new Container({ x: 16, y: -54 });
  const neckShape = new Graphics()
    .moveTo(-10, 6).bezierCurveTo(-6, -5, -1, -14, 3, -24)
    .quadraticCurveTo(6, -30, 12, -33).lineTo(22, -29)
    .bezierCurveTo(17, -23, 14, -16, 12, -8)
    .quadraticCurveTo(9, 5, 3, 10).quadraticCurveTo(-4, 13, -10, 6)
    .closePath().fill(coat)
    .moveTo(-4, -7).quadraticCurveTo(2, -24, 10, -31).stroke(rim)
    .moveTo(15, -18).quadraticCurveTo(10, -2, 5, 5)
    .stroke({ ...rim, color: 0x647d91, alpha: .31 });
  const head = new Container({ x: 15, y: -31 });
  const farEar = new Graphics({ x: 1, y: -5 })
    .moveTo(-2, 2).bezierCurveTo(-2, -7, 3, -15, 8, -18)
    .bezierCurveTo(11, -12, 7, -2, 3, 2).closePath().fill(farSide)
    .moveTo(2, -3).quadraticCurveTo(4, -11, 8, -16).stroke({ ...rim, alpha: .33 });
  const face = new Graphics()
    .moveTo(-9, 5).bezierCurveTo(-9, -3, -5, -9, 1, -9)
    .quadraticCurveTo(7, -9, 10, -6).lineTo(20, -3)
    .quadraticCurveTo(23, -2, 22, 2).quadraticCurveTo(21, 5, 17, 5)
    .lineTo(10, 5).quadraticCurveTo(6, 10, 1, 10)
    .lineTo(-5, 9).closePath().fill(coat)
    .moveTo(3, -8).quadraticCurveTo(7, -8, 10, -6).lineTo(21, -2).stroke(rim)
    .ellipse(7, -3, 1.26, .91).fill({ color: 0xb4c4cb, alpha: .73 })
    .ellipse(20, .2, 1.75, 1.35).fill(0x18232c);
  const nearEar = new Graphics({ x: -3, y: -5 })
    .moveTo(0, 2).bezierCurveTo(-6, 0, -13, -10, -13, -18)
    .bezierCurveTo(-8, -20, 0, -11, 3, -3).quadraticCurveTo(4, 1, 0, 2).closePath().fill(coat)
    .moveTo(-12, -17).quadraticCurveTo(-4, -15, 1, -5).stroke(rim)
    .moveTo(-10, -14).quadraticCurveTo(-9, -9, -2, -3)
    .stroke({ color: 0x496272, alpha: .55, width: .66 });
  head.addChild(farEar, face, nearEar);
  neck.addChild(neckShape, head);
  view.addChild(farLegs, nearLegs, neck, torso);

  return {
    view,
    update(look: number, time: number) {
      const breath = Math.sin(time * Math.PI / 3);
      torso.scale.y = 1 + .009 * breath;
      neck.rotation = .13 - .22 * look + .008 * breath;
      head.rotation = -.38 * look;
      nearEar.rotation = -.08 + .20 * look + .046 * Math.sin(time * .83);
      farEar.rotation = -.045 * Math.sin(time * .66 + 1);
    },
  };
}
