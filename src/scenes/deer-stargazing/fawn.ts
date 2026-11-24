import { Container, Graphics } from 'pixi.js';

export function createFawn() {
  const view = new Container({ eventMode: 'none' });
  const coat = 0x050b14;
  const legs = new Graphics()
    .moveTo(-31, -43).lineTo(-25, -29).lineTo(-31, -14).lineTo(-31, 0).lineTo(-37, 0)
    .lineTo(-37, -17).lineTo(-35, -34).closePath().fill(0x081321)
    .moveTo(13, -45).lineTo(19, -35).lineTo(19, -14).lineTo(23, 0).lineTo(17, 0)
    .lineTo(14, -12).lineTo(11, -31).closePath().fill(0x081321)
    .moveTo(-36, -52).bezierCurveTo(-24, -50, -27, -35, -30, -32)
    .lineTo(-39, -19).lineTo(-43, -4).lineTo(-43, 0).lineTo(-50, 0).lineTo(-47, -8)
    .lineTo(-46, -24).lineTo(-40, -35).lineTo(-43, -45).closePath().fill(coat)
    .moveTo(12, -49).bezierCurveTo(22, -52, 23, -44, 20, -36)
    .lineTo(13, -21).lineTo(10, -5).lineTo(12, 0).lineTo(4, 0).lineTo(4, -19)
    .lineTo(8, -35).lineTo(6, -42).closePath().fill(coat);

  const torso = new Graphics()
    .moveTo(-42, -55).quadraticCurveTo(-50, -48, -47, -43)
    .quadraticCurveTo(-43, -45, -42, -49).bezierCurveTo(-46, -36, -24, -34, -12, -37)
    .bezierCurveTo(1, -36, 4, -32, 16, -38).bezierCurveTo(28, -44, 27, -58, 17, -59)
    .bezierCurveTo(-1, -55, -22, -66, -38, -58).closePath().fill(coat);

  const head = new Container({ x: 15, y: -51 });
  const farEar = new Graphics()
    .moveTo(16, -46).quadraticCurveTo(13, -61, 18, -65)
    .quadraticCurveTo(24, -63, 22, -49).closePath().fill(0x071421);
  const face = new Graphics()
    .moveTo(-12, 17).bezierCurveTo(-2, 6, 4, -6, 14, -23)
    .bezierCurveTo(21, -35, 24, -47, 29, -50)
    .bezierCurveTo(34, -56, 41, -53, 46, -50)
    .lineTo(54, -53).quadraticCurveTo(59, -55, 58, -49)
    .quadraticCurveTo(59, -45, 51, -42).lineTo(39, -37)
    .bezierCurveTo(29, -29, 28, -16, 16, 5).quadraticCurveTo(10, 17, -12, 17)
    .closePath().fill(coat)
    .moveTo(44, -50).quadraticCurveTo(51, -51, 56, -53)
    .stroke({ color: 0x55788c, alpha: .68, width: .90 });
  const nearEar = new Graphics()
    .moveTo(0, 1).bezierCurveTo(-5, -2, -12, -10, -12, -17)
    .quadraticCurveTo(-1, -19, 4, -4).closePath().fill(0x07111b)
    .moveTo(-11, -16).quadraticCurveTo(-3, -17, 1, -8)
    .stroke({ color: 0x52748d, alpha: .63, width: .9 });
  farEar.position.set(11, 0);
  nearEar.position.set(28, -49);
  head.addChild(farEar, face, nearEar);
  view.addChild(legs, torso, head);

  return {
    view,
    update(look: number, attention: number, time: number) {
      const breath = Math.sin(time * Math.PI / 3.0);
      torso.scale.y = 1 + .010 * breath;
      head.rotation = .13 - .40 * look + .005 * breath;
      nearEar.rotation = .17 - .30 * attention + .026 * Math.sin(time * .83);
      farEar.rotation = -.035 * Math.sin(time * .66 + 1);
    },
  };
}
