import { Graphics } from 'pixi.js';
import { easedRange, type solarLayout } from '../../visuals/solar/eclipse.ts';

type Point = [number, number, number];
type Face = { vertices: number[]; peak?: number };

const MORAVIAN_STAR_RADIUS = 1.075;
const CORE_RADIUS = .51;
const SHORT_TIP_RADIUS = .88;
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const subtract = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const multiply = (v: Point, scale: number): Point => [v[0] * scale, v[1] * scale, v[2] * scale];
const unit = (v: Point): Point => multiply(v, 1 / Math.hypot(...v));
const cross = (a: Point, b: Point): Point => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

function makeStarGeometry() {
  const core: Point[] = [];
  const peaks: { normal: Point; base: number; long: boolean }[] = [];
  const faces: Face[] = [];
  const signs = [-1, 1];
  // The 24 vertices of a rhombicuboctahedron, scaled to the body's radius.
  for (const axis of [0, 1, 2] as const) {
    for (const x of signs) for (const y of signs) for (const z of signs) {
      const p: Point = [x, y, z];
      p[axis] *= 1 + Math.SQRT2;
      core.push(multiply(unit(p), CORE_RADIUS));
    }
  }

  for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) {
    const order = Number(x !== 0) + Number(y !== 0) + Number(z !== 0);
    if (order === 0) continue;
    const normal = unit([x, y, z]);
    const heights = core.map(point => dot(normal, point));
    const base = Math.max(...heights);
    const u = unit(cross(normal, Math.abs(normal[0]) > .8 ? [0, 1, 0] : [1, 0, 0]));
    const v = cross(normal, u);
    const bearing = (index: number) => Math.atan2(dot(v, core[index]!), dot(u, core[index]!));
    const rim = heights.flatMap((height, index) => Math.abs(height - base) < 1e-6 ? [index] : [])
      .sort((a, b) => bearing(a) - bearing(b));
    if (order === 2) {
      faces.push({ vertices: rim });
      continue;
    }
    const peak = peaks.length;
    peaks.push({ normal, base, long: order === 1 });
    rim.forEach((point, index) => {
      faces.push({ vertices: [point, rim[(index + 1) % rim.length]!, core.length + peak], peak });
    });
  }
  return { core, peaks, faces };
}

const shape = makeStarGeometry();
const lightDirection = unit([-.52, -.72, .82]);

export interface MoravianPose {
  body: number;
  longTips: number;
  shortTips: number;
  ignition: number;
  lightTravel: number;
}

export function sampleMoravianStar(q: number): MoravianPose {
  return {
    body: easedRange(q, .16, .31),
    longTips: easedRange(q, .24, .412),
    shortTips: easedRange(q, .29, .435),
    ignition: easedRange(q, .36, .465) * (1 - easedRange(q, .465, .585)),
    lightTravel: easedRange(q, .37, .521),
  };
}

export function createMoravianStar() {
  const view = new Graphics({ eventMode: 'none' });
  return {
    view,
    update(layout: ReturnType<typeof solarLayout>, pose: MoravianPose, time: number) {
      view.clear();
      view.visible = pose.body > .001;
      if (!view.visible) return;
      view.position.set(layout.x, layout.y);

      const yaw = .65 + time * .205;
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const pitch = .27, cp = Math.cos(pitch), sp = Math.sin(pitch);
      const roll = .21, cr = Math.cos(roll), sr = Math.sin(roll);
      function orient([x, y, z]: Point): Point {
        const horizontal = cy * x + sy * z;
        const depth = cy * z - sy * x;
        const vertical = cp * y - sp * depth;
        return [cr * horizontal - sr * vertical, sr * horizontal + cr * vertical, sp * y + cp * depth];
      }

      const bodyScale = 1 + .42 * (1 - pose.body);
      const points = shape.core.map(point => orient(multiply(point, bodyScale)));
      for (const { normal, base, long } of shape.peaks) {
        const growth = long ? pose.longTips : pose.shortTips;
        const radius = long ? MORAVIAN_STAR_RADIUS : SHORT_TIP_RADIUS;
        const height = base * bodyScale * (1 - growth) + radius * growth;
        points.push(orient(multiply(normal, height)));
      }
      const visible = shape.faces.map(face => {
        const corners = face.vertices.map(index => points[index]!);
        const [a, b, c] = [corners[0]!, corners[1]!, corners[2]!];
        const normal = unit(cross(subtract(b, a), subtract(c, a)));
        const depth = corners.reduce((sum, point) => sum + point[2], 0) / corners.length;
        return { corners, normal, depth, peak: face.peak };
      }).filter(face => face.normal[2] > 0).sort((a, b) => a.depth - b.depth);

      const scale = layout.radius;
      const shimmer = .95 + .05 * Math.cos(time * 1.04);
      const opacity = easedRange(pose.body, 0, .69);
      for (const { corners, normal, peak } of visible) {
        const mainTip = peak !== undefined && shape.peaks[peak]!.long;
        const extension = peak === undefined ? 0 : mainTip ? pose.longTips : pose.shortTips;
        const light = Math.max(0, dot(normal, lightDirection));
        const luminance = .16 + .56 * light + .18 * pose.ignition;
        const tint = (Math.round(255 * luminance) << 16)
          | (Math.round((137 + 54 * light) * luminance) << 8)
          | Math.round((44 + 82 * light) * luminance);
        const polygon = corners.flatMap(([x, y]) => [x * scale, y * scale]);
        view.poly(polygon).fill({ color: tint, alpha: opacity * (.78 + .19 * light) });
        view.stroke({ color: 0xffcf85, width: .72, alpha: opacity * shimmer * (
          .08 + .17 * light + extension * (.12 + .15 * pose.ignition)
        ) });
        if (peak !== undefined && extension > .35 && pose.ignition > .01) {
          const [start, , tip] = corners;
          const travel = easedRange(pose.lightTravel, mainTip ? 0 : .13, 1);
          const tail = Math.max(0, travel - .32);
          const dx = tip![0] - start![0], dy = tip![1] - start![1];
          view.moveTo((start![0] + dx * tail) * scale, (start![1] + dy * tail) * scale)
            .lineTo((start![0] + dx * travel) * scale, (start![1] + dy * travel) * scale)
            .stroke({ color: 0xffdc9e, width: .9, alpha: pose.ignition * (.2 + .36 * light) });
        }
      }
      for (const [index, peak] of shape.peaks.entries()) {
        const [x, y, z] = points[shape.core.length + index]!;
        const extension = peak.long ? pose.longTips : pose.shortTips;
        const alpha = opacity * easedRange(extension, .34, 1) * easedRange(z, .06, .7)
          * shimmer * ((peak.long ? .53 : .32) + .34 * pose.ignition);
        if (alpha > .007) {
          const radius = peak.long ? 1.05 : .74;
          view.circle(x * scale, y * scale, radius * 2.4).fill({ color: 0xff982d, alpha: alpha * .14 });
          view.circle(x * scale, y * scale, radius).fill({ color: 0xffe4b0, alpha });
        }
      }
      return layout.y + Math.min(...points.map(point => point[1])) * layout.radius;
    },
  };
}
