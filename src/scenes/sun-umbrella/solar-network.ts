import { Geometry, Mesh, Shader, UniformGroup } from 'pixi.js';
import type { SceneContext } from '../../engine/contracts.ts';
import { seededRandom } from '../../visuals/galaxy/galaxy.ts';
import { lunarGeometry, type solarLayout } from '../../visuals/solar/eclipse.ts';

type Point = [number, number, number];
const pointCount = 172;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));

const vertex = `#version 300 es
precision highp float;
in vec2 aPosition;
in vec3 aStart;
in vec3 aEnd;
in vec2 aStyle;
out vec2 vPoint;
out vec2 vUV;
out float vDepth;
flat out vec2 vStyle;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform float uTime;
uniform float uPixel;

vec3 orient(vec3 p) {
  float angle = .65 + uTime * .105;
  float c = cos(angle), s = sin(angle);
  vec3 turned = vec3(c*p.x + s*p.z, p.y, -s*p.x + c*p.z);
  return vec3(.938 * turned.x - .347 * turned.y, .347 * turned.x + .938 * turned.y, turned.z);
}

void main() {
  vec3 start = orient(aStart);
  vec3 end = orient(aEnd);
  float dotSize = aStyle.x;
  vUV = aPosition;
  vStyle = aStyle;
  if (dotSize > 0.) {
    vDepth = start.z;
    vPoint = start.xy + aPosition * uPixel * dotSize * 3.5;
  } else {
    vec3 at = mix(start, end, aPosition.x * .5 + .5);
    vec2 axis = end.xy - start.xy;
    vec2 normal = vec2(-axis.y, axis.x) / max(length(axis), .00001);
    vDepth = at.z;
    vPoint = at.xy + normal * aPosition.y * uPixel * 1.65;
  }
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(vPoint, 1.)).xy, 0., 1.);
}`;

const fragment = `#version 300 es
precision highp float;
in vec2 vPoint;
in vec2 vUV;
in float vDepth;
flat in vec2 vStyle;
out vec4 finalColor;
uniform float uUncover;
uniform float uPresentation;
uniform float uPixel;
uniform float uTime;
uniform float uVisibility;
uniform float uCooling;
${lunarGeometry}

void main() {
  float aperture = smoothstep(-uPixel, uPixel, lunarEdge(vPoint - moonCenter(uUncover)));
  if (aperture < .001) discard;

  float lightPosition = mix(1.27, -1.30, uPresentation);
  float fromLight = vPoint.x + .23 * vPoint.y - lightPosition;
  float wave = 4. * fromLight;
  float sweep = exp(-wave * wave) * (1. - smoothstep(.82, 1., uPresentation));
  float front = smoothstep(-.22, .35, vDepth);
  float depth = mix(.082, 1., front);
  float energy = .90 + .10 * sin(uTime * 1.10 + vStyle.y * 31.);
  bool isStar = vStyle.x > 0.;
  float r = isStar ? length(vUV) : abs(vUV.y);
  float core = isStar ? 1. - smoothstep(.12, .37, r) : 1. - smoothstep(.07, .34, r);
  float glow = (1. - smoothstep(.30, 1., r)) * exp(-r * r * 4.);
  vec2 arms = abs(vUV);
  float sparkle = exp(-min(arms.x * 20. + arms.y * 3.6, arms.y * 20. + arms.x * 3.6))
    * (1. - smoothstep(.31, 1., r)) * smoothstep(.80, 1., vStyle.y) * front;
  // Traveling warm energy pulses gliding gently along the spherical constellation edges.
  float edgePulse = pow(.5 + .5 * sin(vUV.x * 2.8 - uTime * 2.15 + vStyle.y * 27.), 5.0) * front;
  float ink = isStar
    ? core * (.82 + .30 * vStyle.y + .22 * sweep) + glow * (.20 + .24 * sweep) + sparkle * (.28 + .30 * sweep)
    : (core * (.46 + .32 * edgePulse) + glow * (.09 + .10 * edgePulse)) * (.52 + .48 * vStyle.y) * (1. + .90 * sweep);
  float fade = smoothstep(.012, .053, uUncover);
  vec3 gold = mix(vec3(1., .49, .16), vec3(1., .84, .54), front * (.52 + .44 * vStyle.y));
  vec3 warm = isStar
    ? mix(gold, vec3(1., .96, .82), core * front * vStyle.y)
    : mix(gold, vec3(1., .95, .78), edgePulse * .55);
  vec3 blue = mix(vec3(.19, .37, .94), vec3(.72, .88, 1.), front * (.34 + .54 * vStyle.y));
  vec3 color = mix(warm, blue, uCooling);
  float alpha = aperture * ink * depth * fade * energy * uVisibility;
  finalColor = vec4(color * alpha, alpha);
}`;

export function createSolarNetwork(context: SceneContext) {
  const random = seededRandom(context.seed);
  const points = Array.from({ length: pointCount }, (_, index): Point => {
    const y = 1 - 2 * (index + .20 + .60 * random()) / pointCount;
    const angle = index * goldenAngle + .19 * (random() - .5);
    const radius = Math.sqrt(1 - y * y);
    return [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
  });
  const quadCorners: Point[] = [[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]];
  const corners: number[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  const style: number[] = [];
  const indices: number[] = [];
  function quad(start: Point, end: Point, size: number, intensity: number) {
    const base = corners.length / 2;
    for (const [x, y] of quadCorners) {
      corners.push(x, y);
      starts.push(...start);
      ends.push(...end);
      style.push(size, intensity);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  // Connect the closest points on the sphere, keeping each undirected edge once.
  const edges = new Set<number>();
  points.forEach((point, i) => {
    const neighbors = points.map(([x, y, z], j) => ({
      j, distance: (x - point[0]) ** 2 + (y - point[1]) ** 2 + (z - point[2]) ** 2,
    })).filter(({ j }) => j !== i).sort((a, b) => a.distance - b.distance);
    for (const { j } of neighbors.slice(0, i % 3 === 0 ? 4 : 3)) {
      const edge = Math.min(i, j) * pointCount + Math.max(i, j);
      if (edges.has(edge)) continue;
      edges.add(edge);
      quad(point, points[j]!, 0, random());
    }
  });
  points.forEach(point => {
    const intensity = random();
    quad(point, point, .74 + .81 * intensity ** 2, intensity);
  });

  const geometry = new Geometry({
    attributes: {
      aPosition: { buffer: new Float32Array(corners), format: 'float32x2' },
      aStart: { buffer: new Float32Array(starts), format: 'float32x3' },
      aEnd: { buffer: new Float32Array(ends), format: 'float32x3' },
      aStyle: { buffer: new Float32Array(style), format: 'float32x2' },
    },
    indexBuffer: new Uint32Array(indices),
  });
  const uniforms = new UniformGroup({
    uUncover: { value: 0, type: 'f32' },
    uPresentation: { value: 0, type: 'f32' },
    uPixel: { value: 1, type: 'f32' },
    uTime: { value: 0, type: 'f32' },
    uVisibility: { value: 1, type: 'f32' },
    uCooling: { value: 0, type: 'f32' },
  });
  const shader = Shader.from({ gl: { vertex, fragment }, resources: { uniforms } });
  context.own({ dispose() { geometry.destroy(true); shader.destroy(); } });
  const view = new Mesh({ geometry, shader, blendMode: 'add', eventMode: 'none' });
  return {
    view,
    update(layout: ReturnType<typeof solarLayout>, uncover: number, time: number, presentation: number, visibility: number,
      cooling: number) {
      view.visible = uncover > .012 && visibility > .001;
      view.position.set(layout.x, layout.y);
      view.scale.set(layout.radius);
      Object.assign(uniforms.uniforms, {
        uUncover: uncover, uPresentation: presentation, uPixel: 1 / layout.radius, uTime: time, uVisibility: visibility,
        uCooling: cooling,
      });
    },
  };
}
