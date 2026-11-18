import { Container, Geometry, Mesh, MeshGeometry, Rectangle, Shader, UniformGroup } from 'pixi.js';
import type { Scene, SceneContext, SceneFrame, Viewport } from '../../engine/contracts.ts';
import { densityMap, generateGalaxy } from './galaxy.ts';
import { NEBULA_FRAGMENT, NEBULA_VERTEX, STAR_FRAGMENT, STAR_VERTEX } from './shaders.ts';
import { reportStarfieldStatus, starfieldTuning } from './settings.ts';

export function createScene(): Scene {
  const view = new Container({ eventMode: 'none' });
  let viewport: Viewport;
  let frame: SceneFrame | undefined;
  let context: SceneContext;
  let nebula: Mesh<MeshGeometry, Shader> | undefined;
  let stars: Mesh<Geometry, Shader> | undefined;
  let settings = starfieldTuning.snapshot();
  let stopTuning: (() => void) | undefined;
  let disposed = false;
  let rotationOffset = 0, noiseOffset = 0, twinkleOffset = 0;
  const cloudUniforms = new UniformGroup({
    uResolution: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
    uCenter: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
    uAxisRatio: { value: .616, type: 'f32' }, uViewAngle: { value: 0, type: 'f32' },
    uRadius: { value: 1, type: 'f32' },
    uRotation: { value: 0, type: 'f32' }, uNoiseTime: { value: 0, type: 'f32' },
    uSeed: { value: 0, type: 'f32' }, uIntensity: { value: .8, type: 'f32' }, uDetail: { value: 1, type: 'f32' },
  });
  const starUniforms = new UniformGroup({
    uCenter: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
    uAxisRatio: { value: .616, type: 'f32' }, uViewAngle: { value: 0, type: 'f32' },
    uFieldRadius: { value: 1, type: 'f32' },
    uRadius: { value: 1, type: 'f32' }, uRotation: { value: 0, type: 'f32' },
    uTwinkleTime: { value: 0, type: 'f32' }, uTwinkleFloor: { value: .48, type: 'f32' },
    uBrightness: { value: 1, type: 'f32' }, uFraction: { value: 1, type: 'f32' },
  });
  function resize(next: Viewport) {
    viewport = next;
    const bounds = new Rectangle(0, 0, next.width, next.height);
    view.boundsArea = bounds;
    if (nebula) nebula.boundsArea = bounds;
    if (stars) stars.boundsArea = bounds;
    if (nebula) reportStarfieldStatus({ state: 'ready', message: 'Galaxy · WebGL 实时星云', starCount: next.mobile ? 15400 : 28000,
      cloudSize: [Math.round(next.width * next.density), Math.round(next.height * next.density)], starSize: [96,96], pixels: 96 * 96 });
  }
  function ownGpu(geometry: Geometry, shader: Shader) {
    context.own({ dispose() { geometry.destroy(true); shader.destroy(true); } });
  }
  return {
    view,
    async prepare(next, signal) {
      context = next; viewport = next.viewport;
      signal.throwIfAborted();
      const points = generateGalaxy(context.seed);
      const density = context.createTexture(densityMap(points), 96, 96);
      const cloudGeometry = new MeshGeometry({ positions: new Float32Array([0,0, 1,0, 1,1, 0,1]), uvs: new Float32Array([0,0, 1,0, 1,1, 0,1]), indices: new Uint32Array([0,1,2,0,2,3]) });
      const cloudShader = Shader.from({ gl: { vertex: NEBULA_VERTEX, fragment: NEBULA_FRAGMENT }, resources: { cloudUniforms, uDensityMap: density.texture.source } });
      ownGpu(cloudGeometry, cloudShader);
      nebula = new Mesh({ geometry: cloudGeometry, shader: cloudShader });
      view.addChild(nebula);
      cloudUniforms.uniforms.uSeed = (context.seed % 997) / 997;

      const count = points.length;
      const corners = new Float32Array(count * 8), uvs = new Float32Array(count * 8);
      const properties = new Float32Array(count * 16), colors = new Float32Array(count * 16), ranks = new Float32Array(count * 4), fields = new Float32Array(count * 4);
      const indices = new Uint32Array(count * 6);
      points.forEach((star, i) => {
        corners.set([-1,-1, 1,-1, 1,1, -1,1], i * 8);
        uvs.set([0,0, 1,0, 1,1, 0,1], i * 8);
        for (let j = 0; j < 4; j++) {
          properties.set([star.radius, star.angle, star.size * 3.2, star.dust ? -1 : star.phase], i * 16 + j * 4);
          colors.set([...star.color, star.alpha], i * 16 + j * 4);
          ranks[i * 4 + j] = star.rank; fields[i * 4 + j] = star.population === 'field' ? 1 : 0;
        }
        const v = i * 4;
        indices.set([v,v+1,v+2,v,v+2,v+3], i * 6);
      });
      const geometry = new Geometry({ attributes: {
        aPosition: { buffer: corners, format: 'float32x2' }, aUV: { buffer: uvs, format: 'float32x2' },
        aStar: { buffer: properties, format: 'float32x4' }, aColor: { buffer: colors, format: 'float32x4' }, aRank: { buffer: ranks, format: 'float32' }, aField: { buffer: fields, format: 'float32' },
      }, indexBuffer: indices });
      const shader = Shader.from({ gl: { vertex: STAR_VERTEX, fragment: STAR_FRAGMENT }, resources: { starUniforms } });
      ownGpu(geometry, shader);
      stars = new Mesh({ geometry, shader, blendMode: 'add' });
      view.addChild(stars);
      signal.throwIfAborted();
      stopTuning = starfieldTuning.subscribe((nextSettings) => {
        const time = frame?.ambientTime ?? 0;
        rotationOffset += time * (settings.rotationSpeed - nextSettings.rotationSpeed);
        noiseOffset += time * (settings.nebulaSpeed - nextSettings.nebulaSpeed);
        twinkleOffset += time * (settings.twinkleSpeed - nextSettings.twinkleSpeed);
        settings = { ...nextSettings }; context.invalidate();
      });
      resize(viewport);
    },
    resize,
    sample(next) { frame = next; },
    render() {
      if (!frame || disposed) return;
      const { width, height, mobile } = viewport;
      const center = new Float32Array([width * .5, height * (mobile ? .48 : .51)]);
      const axisRatio = Math.cos(settings.inclinationDegrees * Math.PI / 180);
      // Cover the viewport with the inclined disk rather than fitting its whole
      // outline inside it. Include the farthest corner and the soft outer fade.
      const halfWidth = Math.max(center[0]!, width - center[0]!);
      const halfHeight = Math.max(center[1]!, height - center[1]!);
      const radius = Math.hypot(halfWidth, halfHeight / axisRatio) / .95 * settings.galaxyScale;
      const viewAngle = 0;
      const rotation = frame.ambientTime * settings.rotationSpeed + rotationOffset;
      Object.assign(cloudUniforms.uniforms, {
        uResolution: new Float32Array([width, height]), uCenter: center, uRadius: radius,
        uAxisRatio: axisRatio, uViewAngle: viewAngle, uRotation: rotation,
        uNoiseTime: frame.ambientTime * settings.nebulaSpeed + noiseOffset,
        uIntensity: settings.nebulaIntensity, uDetail: frame.quality === 'economy' ? 0 : 1,
      });
      Object.assign(starUniforms.uniforms, {
        uCenter: center, uRadius: radius, uAxisRatio: axisRatio, uViewAngle: viewAngle, uRotation: rotation,
        uFieldRadius: Math.hypot(width, height) * .5,
        uTwinkleTime: frame.ambientTime * settings.twinkleSpeed + twinkleOffset,
        uTwinkleFloor: settings.twinkleFloor, uBrightness: settings.starBrightness,
        uFraction: (mobile ? .55 : 1) * (frame.quality === 'economy' ? .7 : 1),
      });
    },
    reset(reason) { if (reason === 'reenter') rotationOffset = noiseOffset = twinkleOffset = 0; },
    dispose() {
      if (disposed) return;
      disposed = true; stopTuning?.();
      view.destroy({ children: true }); frame = undefined;
      // Shader, geometry and texture ownership belongs to the manager's resource scope.
    },
  };
}
