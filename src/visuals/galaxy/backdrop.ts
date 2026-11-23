import { Color, Container, Geometry, Mesh, MeshGeometry, Rectangle, Shader, UniformGroup } from 'pixi.js';
import type { Scene, SceneContext, SceneFrame, Viewport } from '../../engine/contracts.ts';
import { butterflySourcePools, generateGalaxy, type GalaxyStar } from './galaxy.ts';
import { MAX_MORPH_SOURCES, MORPH_STAR_VERTEX, NUCLEUS_FRAGMENT, NUCLEUS_VERTEX, STAR_FRAGMENT, STAR_VERTEX } from './shaders.ts';
import { reportStarfieldStatus, starfieldTuning } from './settings.ts';
import { sampleCoreOpening, sampleEntrance, sampleScrollEntrance, storyStarfieldProgress } from './entrance.ts';
import { RIBBON_PALETTES } from './palettes.ts';
import { GALAXY_SEED, departureTravel, galaxyProjection, type GalaxyProjection } from './sampling.ts';
import type { StarfieldSettings } from './settings.ts';

export interface GalaxyFrame {
  points: readonly GalaxyStar[]; projection: GalaxyProjection; settings: Readonly<StarfieldSettings>;
  flowPhase: number; ribbonPhase: number; twinkleTime: number; revealRadius: number;
  flowAt: (time: number) => number; clockKey: string;
  armTravel: [number, number];
}
export interface GalaxyBackdrop extends Scene {
  state(): GalaxyFrame;
  suppressSources(sources: readonly { id: number; amount: number }[]): void;
  setCore(gain: number, scale: number, stars: number): void;
}
// Selected sources stay within reach during a long hold. Other stars keep flowing.
function sourceDrift(time: number) {
  const elapsed = Math.max(0, time);
  return 3 * elapsed / (9 + elapsed);
}

export function createGalaxyBackdrop(morph = false, populationMode: 'all' | 'center' | 'field' = 'all'): GalaxyBackdrop {
  const view = new Container({ eventMode: 'none' });
  let viewport: Viewport;
  let frame: SceneFrame | undefined;
  let context: SceneContext;
  let nucleus: Mesh<MeshGeometry, Shader> | undefined;
  let stars: Mesh<Geometry, Shader> | undefined;
  let settings = starfieldTuning.snapshot();
  let stopTuning: (() => void) | undefined;
  let disposed = false;
  let flowOffset = 0, sourceFlowOffset = 0, ribbonOffset = 0, twinkleOffset = 0;
  let points: GalaxyStar[] = [];
  let sampled: GalaxyFrame;
  let coreGain = 1, coreScale = 1, bulgeGain = 1;
  const armTravel = new Float32Array(2);
  const sources = new Float32Array(MAX_MORPH_SOURCES * 2);
  const sourceUniforms = new UniformGroup({ uMorphSources: { value: sources, type: 'vec4<f32>', size: MAX_MORPH_SOURCES / 2 },
    uMorphCount: { value: 0, type: 'i32' } });
  const coreTint = new Color(settings.coreTint).toRgbArray(new Float32Array(3));
  const ribbonColors = Array.from({ length: 4 }, () => new Float32Array(3));
  function updateColors() {
    new Color(settings.coreTint).toRgbArray(coreTint);
    const palette = RIBBON_PALETTES[settings.ribbonPalette === 'solid' ? 'blue-violet' : settings.ribbonPalette];
    palette.colors.forEach((color, i) => new Color(color).toRgbArray(ribbonColors[i]!));
  }
  updateColors();
  const nucleusUniforms = new UniformGroup({
    uResolution: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
    uCenter: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
    uAxisRatio: { value: .616, type: 'f32' },
    uRadius: { value: 1, type: 'f32' },
    uNucleusGain: { value: 1, type: 'f32' },
    uNucleusScale: { value: 1, type: 'f32' },
    uNucleusWarmth: { value: 1, type: 'f32' },
  });
  const starUniforms = new UniformGroup({
    uCenter: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
    uAxisRatio: { value: .616, type: 'f32' }, uViewAngle: { value: 0, type: 'f32' },
    uFieldRadius: { value: 1, type: 'f32' },
    uRadius: { value: 1, type: 'f32' }, uFlowPhase: { value: 0, type: 'f32' },
    uSourceFlowPhase: { value: 0, type: 'f32' },
    uArmTravel: { value: armTravel, type: 'vec2<f32>' }, uBulgeGain: { value: 1, type: 'f32' },
    uRevealRadius: { value: 0, type: 'f32' }, uFrontGain: { value: 0, type: 'f32' },
    uRibbonPhase: { value: 0, type: 'f32' }, uRibbonWidth: { value: 1, type: 'f32' }, uRibbonEnabled: { value: 1, type: 'f32' },
    uTwinkleTime: { value: 0, type: 'f32' }, uTwinkleFloor: { value: .48, type: 'f32' },
    uBrightness: { value: 1, type: 'f32' }, uFraction: { value: 1, type: 'f32' },
    uNucleusWarmth: { value: 1, type: 'f32' },
    uCoreTint: { value: coreTint, type: 'vec3<f32>' }, uCoreTintAmount: { value: 0, type: 'f32' },
    uRibbonColor0: { value: ribbonColors[0]!, type: 'vec3<f32>' }, uRibbonColor1: { value: ribbonColors[1]!, type: 'vec3<f32>' },
    uRibbonColor2: { value: ribbonColors[2]!, type: 'vec3<f32>' }, uRibbonColor3: { value: ribbonColors[3]!, type: 'vec3<f32>' },
  });
  function sampleGalaxy(current: SceneFrame | undefined) {
    const time = current?.ambientTime ?? 0;
    const reduced = current?.reducedMotion;
    const scrollDriven = current?.scrollDriven;
    const q = storyStarfieldProgress(morph ? 1 : current?.q ?? 0, reduced);
    const entrance = scrollDriven ? sampleScrollEntrance(q) : sampleEntrance(time, reduced);
    const normal = entrance.flowTime + (scrollDriven && !reduced ? time * .42 : 0);
    const sourceTimeAt = scrollDriven
      ? (t: number) => entrance.flowTime + (reduced ? 0 : sourceDrift(t))
      : (t: number) => sampleEntrance(t, reduced).flowTime;
    return { entrance, normal, sourceTimeAt, core: sampleCoreOpening(scrollDriven ? q : 1) };
  }
  function resize(next: Viewport) {
    viewport = next;
    const bounds = new Rectangle(0, 0, next.width, next.height);
    view.boundsArea = bounds;
    if (nucleus) nucleus.boundsArea = bounds;
    if (stars) stars.boundsArea = bounds;
    if (populationMode === 'all' && nucleus) reportStarfieldStatus({ state: 'ready', message: 'Galaxy · 纯黑背景与向外星流', starCount: next.mobile ? 15400 : 28000,
      canvasSize: [Math.round(next.width * next.density), Math.round(next.height * next.density)] });
  }
  function ownGpu(geometry: Geometry, shader: Shader) {
    // Pixi caches identical programs across the two prepared skies. The shader
    // instance is owned here; cached programs live until the renderer releases them.
    context.own({ dispose() { geometry.destroy(true); shader.destroy(); } });
  }
  return {
    view,
    async prepare(next, signal) {
      context = next; viewport = next.viewport;
      signal.throwIfAborted();
      settings = starfieldTuning.snapshot();
      updateColors();
      points = generateGalaxy(GALAXY_SEED);
      if (populationMode !== 'all') points = points.filter(point => point.population === 'field' || (populationMode === 'center' && point.population === 'bulge'));
      if (populationMode !== 'field') {
        const nucleusGeometry = new MeshGeometry({ positions: new Float32Array([0,0, 1,0, 1,1, 0,1]), uvs: new Float32Array([0,0, 1,0, 1,1, 0,1]), indices: new Uint32Array([0,1,2,0,2,3]) });
        const nucleusShader = Shader.from({ gl: { vertex: NUCLEUS_VERTEX, fragment: NUCLEUS_FRAGMENT }, resources: { nucleusUniforms } });
        ownGpu(nucleusGeometry, nucleusShader);
        nucleus = new Mesh({ geometry: nucleusGeometry, shader: nucleusShader });
        view.addChild(nucleus);
      }

      const count = points.length;
      const corners = new Float32Array(count * 8), uvs = new Float32Array(count * 8);
      const properties = new Float32Array(count * 16), colors = new Float32Array(count * 16), ranks = new Float32Array(count * 4), populations = new Float32Array(count * 4);
      const indices = new Uint32Array(count * 6);
      const sourceIds = new Set(populationMode === 'all' ? butterflySourcePools(points).flat().map(source => source.id) : []);
      points.forEach((star, i) => {
        corners.set([-1,-1, 1,-1, 1,1, -1,1], i * 8);
        uvs.set([0,0, 1,0, 1,1, 0,1], i * 8);
        const phase = sourceIds.has(i) ? -star.flowPhase : star.flowPhase;
        for (let j = 0; j < 4; j++) {
          properties.set([star.population === 'arm' ? phase : star.radius, star.population === 'arm' ? star.lane : star.angle, star.size * 3.2, star.dust ? -1 : star.phase], i * 16 + j * 4);
          colors.set([...star.color, star.alpha], i * 16 + j * 4);
          ranks[i * 4 + j] = star.rank; populations[i * 4 + j] = star.population === 'arm' ? star.arm : star.population === 'field' ? 3 : 2;
        }
        const v = i * 4;
        indices.set([v,v+1,v+2,v,v+2,v+3], i * 6);
      });
      const geometry = new Geometry({ attributes: {
        aPosition: { buffer: corners, format: 'float32x2' }, aUV: { buffer: uvs, format: 'float32x2' },
        aStar: { buffer: properties, format: 'float32x4' }, aColor: { buffer: colors, format: 'float32x4' }, aRank: { buffer: ranks, format: 'float32' }, aPopulation: { buffer: populations, format: 'float32' },
      }, indexBuffer: indices });
      const shader = Shader.from({ gl: { vertex: morph ? MORPH_STAR_VERTEX : STAR_VERTEX, fragment: STAR_FRAGMENT }, resources: morph ? { starUniforms, sourceUniforms } : { starUniforms } });
      ownGpu(geometry, shader);
      stars = new Mesh({ geometry, shader, blendMode: 'add' });
      view.addChild(stars);
      signal.throwIfAborted();
      stopTuning = starfieldTuning.subscribe((nextSettings) => {
        const time = frame?.ambientTime ?? 0;
        const { normal, sourceTimeAt } = sampleGalaxy(frame);
        flowOffset += normal * (settings.flowSpeed - nextSettings.flowSpeed);
        sourceFlowOffset += sourceTimeAt(time) * (settings.flowSpeed - nextSettings.flowSpeed);
        ribbonOffset += normal * (settings.flowSpeed * settings.ribbonSpeed - nextSettings.flowSpeed * nextSettings.ribbonSpeed);
        twinkleOffset += time * (settings.twinkleSpeed - nextSettings.twinkleSpeed);
        settings = { ...nextSettings };
        updateColors();
        context.invalidate();
      });
      resize(viewport);
    },
    resize,
    sample(next) { frame = next; },
    render() {
      if (!frame || disposed) return;
      const { width, height, mobile } = viewport;
      const projection = galaxyProjection(viewport, settings);
      const { axisRatio, radius } = projection;
      const center = new Float32Array([projection.centerX, projection.centerY]);
      const viewAngle = 0;
      const { entrance, normal, sourceTimeAt, core } = sampleGalaxy(frame);
      const { flowSpeed, ribbonSpeed } = settings;
      const offset = sourceFlowOffset;
      const flowAt = (time: number) => sourceTimeAt(time) * flowSpeed + offset;
      const flowPhase = normal * flowSpeed + flowOffset;
      const departure = frame.reducedMotion ? Number((frame.departure ?? 0) >= .5) : frame.departure ?? 0;
      const travel = departureTravel(departure, projection);
      armTravel.set(travel);
      sampled = { points, projection, settings, flowPhase,
        flowAt, clockKey: `${flowSpeed}:${offset}:${Boolean(frame.reducedMotion)}`,
        ribbonPhase: normal * flowSpeed * ribbonSpeed + ribbonOffset,
        twinkleTime: frame.ambientTime * settings.twinkleSpeed + twinkleOffset,
        revealRadius: entrance.radius + Math.max(...travel) * 1.2, armTravel: travel };
      const breath = frame.scrollDriven && !frame.reducedMotion ? 1 + .047 * Math.sin(frame.ambientTime * 1.35) : 1;
      if (nucleus) nucleus.visible = coreGain > .0001;
      Object.assign(nucleusUniforms.uniforms, {
        uResolution: new Float32Array([width, height]), uCenter: center, uRadius: radius,
        uAxisRatio: axisRatio, uNucleusGain: coreGain * core.nucleusGain * breath,
        uNucleusScale: coreScale * core.nucleusScale, uNucleusWarmth: core.warmth,
      });
      Object.assign(starUniforms.uniforms, {
        uCenter: center, uRadius: radius, uAxisRatio: axisRatio, uViewAngle: viewAngle, uFlowPhase: flowPhase,
        uSourceFlowPhase: flowAt(frame.ambientTime),
        uRevealRadius: entrance.radius, uFrontGain: entrance.frontGain, uBulgeGain: bulgeGain,
        uRibbonPhase: sampled.ribbonPhase,
        uRibbonWidth: settings.ribbonWidth, uRibbonEnabled: settings.ribbonPalette === 'solid' ? 0 : 1,
        uFieldRadius: Math.hypot(width, height) * .5,
        uTwinkleTime: sampled.twinkleTime,
        uTwinkleFloor: settings.twinkleFloor, uBrightness: settings.starBrightness * core.nucleusGain, uNucleusWarmth: core.warmth,
        uCoreTint: coreTint, uCoreTintAmount: settings.coreTintAmount,
        uFraction: (mobile ? .55 : 1) * (frame.quality === 'economy' ? .7 : 1),
      });
    },
    state() { return sampled; },
    setCore(gain, scale, stars) { coreGain = gain; coreScale = scale; bulgeGain = stars; },
    diagnostics() { return sampled ? { revealRadius: sampled.revealRadius, flowPhase: sampled.flowPhase } : {}; },
    suppressSources(next) {
      const unique = new Map<number, number>();
      next.forEach(source => { if (source.amount > .00001) unique.set(source.id, Math.max(unique.get(source.id) ?? 0, source.amount)); });
      let i = 0;
      for (const [id, amount] of unique) { sources[i * 2] = id; sources[i * 2 + 1] = amount; i++; }
      sourceUniforms.uniforms.uMorphCount = i;
    },
    reset(reason) { if (reason === 'reenter') flowOffset = sourceFlowOffset = ribbonOffset = twinkleOffset = 0; },
    dispose() {
      if (disposed) return;
      disposed = true; stopTuning?.();
      view.destroy({ children: true }); frame = undefined;
      // Shader, geometry and texture ownership belongs to the manager's resource scope.
    },
  };
}
