import { Buffer, BufferUsage, Container, Geometry, Mesh, MeshGeometry, Shader, UniformGroup } from 'pixi.js';
import type { SceneContext } from '../../engine/contracts.ts';
import { easedRange, type solarLayout } from './eclipse.ts';
import { fragment, glintFragment, glintVertex, vertex } from './moravian-light.ts';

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
  const edges = new Map<number, { start: number; end: number; front: number; back: number }>();
  for (const [faceIndex, { vertices }] of faces.entries()) {
    for (const [index, start] of vertices.entries()) {
      const end = vertices[(index + 1) % vertices.length]!;
      const key = Math.min(start, end) * (core.length + peaks.length) + Math.max(start, end);
      const edge = edges.get(key);
      if (edge) edge.back = faceIndex;
      else edges.set(key, { start, end, front: faceIndex, back: faceIndex });
    }
  }
  return { core, peaks, faces, edges: [...edges.values()] };
}

const shape = makeStarGeometry();
const lightDirection = unit([-.52, -.72, .82]);
const FLASH_CYCLE = 5.37;
const FLASH_DURATION = .4;
const flashes = [
  { start: 0, x: .8, y: -.6, preferLong: true },
  { start: 1.10, x: -.8, y: .6, preferLong: true },
  { start: 2.55, x: -.8, y: -.6, preferLong: true },
  { start: 3.77, x: .8, y: .6, preferLong: false },
];

function orientationAt(time: number) {
  const yaw = .65 + time * .205;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const pitch = .27, cp = Math.cos(pitch), sp = Math.sin(pitch);
  const roll = .21, cr = Math.cos(roll), sr = Math.sin(roll);
  return ([x, y, z]: Point): Point => {
    const horizontal = cy * x + sy * z;
    const depth = cy * z - sy * x;
    const vertical = cp * y - sp * depth;
    return [cr * horizontal - sr * vertical, sr * horizontal + cr * vertical, sp * y + cp * depth];
  };
}

function sampleFlash(time: number, strength: number) {
  const phase = time % FLASH_CYCLE;
  const flash = flashes.find(({ start }) => phase >= start && phase < start + FLASH_DURATION);
  if (!flash || strength === 0) return;

  const elapsed = phase - flash.start;
  const peakTime = time - elapsed + .16;
  const orient = orientationAt(peakTime);
  let index = -1;
  let best = -Infinity;
  // Choose at the brightest moment so the flash stays on the same physical tip.
  for (const [candidate, { normal, long }] of shape.peaks.entries()) {
    const [x, y, z] = orient(normal);
    if (z < .13 || Math.hypot(x, y) < .64) continue;
    const score = x * flash.x + y * flash.y + z * .2 + (long === flash.preferLong ? 2 : 0);
    if (score > best) {
      index = candidate;
      best = score;
    }
  }
  const intensity = strength * easedRange(elapsed, 0, .10) * (1 - easedRange(elapsed, .16, FLASH_DURATION));
  return { index, intensity };
}

export interface MoravianPose {
  body: number;
  longTips: number;
  shortTips: number;
  ignition: number;
  lightTravel: number;
  solarLight: number;
  cooling: number;
  flashStrength: number;
}

export function sampleMoravianStar(q: number): MoravianPose {
  return {
    body: easedRange(q, .16, .31),
    longTips: easedRange(q, .24, .412),
    shortTips: easedRange(q, .29, .435),
    ignition: easedRange(q, .36, .465) * (1 - easedRange(q, .465, .585)),
    lightTravel: easedRange(q, .37, .521),
    solarLight: 1 - easedRange(q, .16, .39),
    cooling: easedRange(q, .16, .36),
    flashStrength: easedRange(q, .575, .60),
  };
}

const vertexFloats = 10;
export const formedMoravianStar = sampleMoravianStar(1);
const maxVertices = (shape.edges.length + shape.faces.length) * 6;
const barycentric: Point[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

export function createMoravianStar(context: SceneContext) {
  const vertices = new Float32Array(maxVertices * vertexFloats);
  const buffer = new Buffer({ data: vertices, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
  const stride = vertexFloats * Float32Array.BYTES_PER_ELEMENT;
  const geometry = new Geometry({
    attributes: {
      aPosition: { buffer, format: 'float32x3', stride, offset: 0 },
      aBarycentric: { buffer, format: 'float32x3', stride, offset: 12 },
      aSurface: { buffer, format: 'float32x4', stride, offset: 24 },
    },
    indexBuffer: Uint16Array.from({ length: maxVertices }, (_, index) => index),
  });
  const uniforms = new UniformGroup({
    uCooling: { value: 0, type: 'f32' },
    uOpacity: { value: 0, type: 'f32' },
    uTime: { value: 0, type: 'f32' },
    uIgnition: { value: 0, type: 'f32' },
    uTravel: { value: 0, type: 'f32' },
  });
  const shader = Shader.from({ gl: { vertex, fragment }, resources: { uniforms } });
  const glintGeometry = new MeshGeometry({
    positions: new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });
  const glintUniforms = new UniformGroup({
    uIntensity: { value: 0, type: 'f32' },
    uCooling: { value: 1, type: 'f32' },
  });
  const glintShader = Shader.from({ gl: { vertex: glintVertex, fragment: glintFragment }, resources: { uniforms: glintUniforms } });
  context.own({
    dispose() {
      geometry.destroy(true);
      shader.destroy();
      glintGeometry.destroy(true);
      glintShader.destroy();
    },
  });
  const starMesh = new Mesh({ geometry, shader, eventMode: 'none' });
  const glintMesh = new Mesh({ geometry: glintGeometry, shader: glintShader, blendMode: 'add', eventMode: 'none', visible: false });
  const view = new Container({ eventMode: 'none' });
  view.addChild(starMesh, glintMesh);
  let cursor = 0;

  function write(point: Point, edge: Point, facing: number, side: number, rise: number, glow: number) {
    vertices.set(point, cursor);
    vertices.set(edge, cursor + 3);
    vertices[cursor + 6] = facing;
    vertices[cursor + 7] = side;
    vertices[cursor + 8] = rise;
    vertices[cursor + 9] = glow;
    cursor += vertexFloats;
  }

  function shadeTriangle(corners: Point[], indices: Point, hiddenDiagonal: number, isTip: boolean,
    facing: number, side: number, glow: number) {
    for (const [index, cornerIndex] of indices.entries()) {
      const edge = [...barycentric[index]!] as Point;
      // The diagonal used to split each quadrilateral is inside a single face.
      if (hiddenDiagonal >= 0) edge[hiddenDiagonal] = 1;
      write(corners[cornerIndex]!, edge, facing, side, isTip && cornerIndex === 2 ? 1 : 0, glow);
    }
  }

  return {
    view,
    update(layout: ReturnType<typeof solarLayout>, pose: MoravianPose, time: number, reducedMotion = false, visibility = 1) {
      view.visible = pose.body > .001 && visibility > 0;
      if (!view.visible) return {};
      view.position.set(layout.x, layout.y);
      view.scale.set(layout.radius);

      const orient = orientationAt(time);
      const bodyScale = 1 + .42 * (1 - pose.body);
      const points = shape.core.map(point => orient(multiply(point, bodyScale)));
      for (const { normal, base, long } of shape.peaks) {
        const growth = long ? pose.longTips : pose.shortTips;
        const radius = long ? MORAVIAN_STAR_RADIUS : SHORT_TIP_RADIUS;
        const height = base * bodyScale * (1 - growth) + radius * growth;
        points.push(orient(multiply(normal, height)));
      }
      const faces = shape.faces.map(face => {
        const corners = face.vertices.map(index => points[index]!);
        const [a, b, c] = [corners[0]!, corners[1]!, corners[2]!];
        const normal = unit(cross(subtract(b, a), subtract(c, a)));
        const depth = corners.reduce((sum, point) => sum + point[2], 0) / corners.length;
        return { corners, normal, depth, peak: face.peak };
      });

      const scale = layout.radius;
      const opacity = easedRange(pose.body, 0, .69) * visibility;
      const flash = reducedMotion ? undefined : sampleFlash(time, pose.flashStrength);
      const flashPoint = flash && flash.index >= 0 ? points[shape.core.length + flash.index] : undefined;
      const flashAmount = flashPoint && flash ? flash.intensity * easedRange(flashPoint[2], .05, .25) : 0;
      cursor = 0;
      // Draw the short outward spill first so front faces hide contours behind them.
      for (const { start, end, front, back } of shape.edges) {
        const facing = faces[front]!.normal[2] > 0;
        if (facing === (faces[back]!.normal[2] > 0)) continue;
        const innerStart = points[facing ? start : end]!;
        const innerEnd = points[facing ? end : start]!;
        const [dx, dy] = subtract(innerEnd, innerStart);
        const length = Math.hypot(dx, dy);
        if (length < .001) continue;
        const width = .113 + 1 / scale;
        const offsetX = dy * width / length;
        const offsetY = -dx * width / length;
        const outerStart: Point = [innerStart[0] + offsetX, innerStart[1] + offsetY, innerStart[2]];
        const outerEnd: Point = [innerEnd[0] + offsetX, innerEnd[1] + offsetY, innerEnd[2]];
        const strength = -.32 - .12 * pose.ignition;
        write(innerStart, [0, 0, 0], 0, 0, 0, strength);
        write(innerEnd, [0, 1, 0], 0, 0, 0, strength);
        write(outerEnd, [1, 1, 0], 0, 0, 0, strength);
        write(innerStart, [0, 0, 0], 0, 0, 0, strength);
        write(outerEnd, [1, 1, 0], 0, 0, 0, strength);
        write(outerStart, [1, 0, 0], 0, 0, 0, strength);
      }

      const visible = faces.filter(face => face.normal[2] > 0).sort((a, b) => a.depth - b.depth);
      for (const { corners, normal, peak } of visible) {
        const side = .5 + .5 * dot(normal, lightDirection);
        const isTip = peak !== undefined;
        const glow = flash && peak === flash.index ? flashAmount : 0;
        const quad = corners.length === 4;
        shadeTriangle(corners, [0, 1, 2], quad ? 1 : -1, isTip, normal[2], side, glow);
        if (quad) shadeTriangle(corners, [0, 2, 3], 2, false, normal[2], side, 0);
      }
      geometry.indexCount = cursor / vertexFloats;
      buffer.update(cursor * Float32Array.BYTES_PER_ELEMENT);
      Object.assign(uniforms.uniforms, {
        uCooling: pose.cooling, uOpacity: opacity, uTime: time,
        uIgnition: pose.ignition, uTravel: .28 + pose.lightTravel * .74,
      });

      const top = layout.y + Math.min(...points.map(point => point[1])) * scale;
      if (!flash || !flashPoint || flashAmount <= .01) {
        glintMesh.visible = false;
        return { top };
      }
      glintMesh.visible = true;
      glintMesh.position.set(flashPoint[0], flashPoint[1]);
      glintMesh.scale.set(.32 + .12 * flashAmount);
      glintUniforms.uniforms.uIntensity = flashAmount * opacity;
      glintUniforms.uniforms.uCooling = pose.cooling;
      return { top, flare: {
        index: flash.index, x: layout.x + flashPoint[0] * scale, y: layout.y + flashPoint[1] * scale, intensity: flashAmount,
      } };
    },
  };
}
