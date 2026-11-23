/** Galaxy-plane layout inspired by guinetik/gcanvas's logarithmic arms.
 * All randomness is local to the scene seed; geometry does not depend on viewport or loading order. */
export const GALAXY_STRUCTURE = { armStart: .065, pitch: .31, armPhase: .72 } as const;
export const GALAXY_FLOW = { radialSpan: 1.12, radialPower: .82, fadeIn: .025, fadeOut: .93 } as const;
export interface GalaxyStar { population: 'arm' | 'bulge' | 'field'; hii: boolean; x: number; y: number; radius: number; angle: number; flowPhase: number; arm: number; lane: number; size: number; phase: number; color: [number, number, number]; alpha: number; dust: boolean; rank: number }
export const MORPH_SOURCES_PER_ARM = 192;
export function butterflySourcePools(points: readonly GalaxyStar[]) {
  const pools: { id: number; star: GalaxyStar }[][] = [[], []];
  points.forEach((star, id) => {
    if (star.population !== 'arm' || star.dust || star.rank >= .32 || Math.abs(star.lane) >= .9) return;
    const pool = pools[star.arm]!;
    if (pool.length < MORPH_SOURCES_PER_ARM) pool.push({ id, star });
  });
  return pools;
}
export function seededRandom(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let n = Math.imul(state ^ (state >>> 15), 1 | state);
    n ^= n + Math.imul(n ^ (n >>> 7), 61 | n);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}
const colors: [number, number, number][] = [[1,.55,.28],[1,.78,.48],[1,.92,.76],[.66,.78,1],[.38,.55,1]];
export function generateGalaxy(seed: number, count = 28000): GalaxyStar[] {
  const random = seededRandom(seed);
  const gaussian = () => Math.sqrt(-2 * Math.log(Math.max(1e-7, random()))) * Math.cos(random() * Math.PI * 2);
  const regions = Array.from({ length: 2 }, () => Array.from({ length: 14 }, () => random() < .22));
  return Array.from({ length: count }, (_, i) => {
    const field = i % 9 === 0;
    const bulge = i % 13 === 0;
    const flowPhase = random();
    let radius = field ? Math.sqrt(flowPhase) * 1.5 : bulge ? .002 + Math.pow(flowPhase, 1.7) * .253 : GALAXY_STRUCTURE.armStart + Math.pow(flowPhase, GALAXY_FLOW.radialPower) * GALAXY_FLOW.radialSpan;
    const arm = i % 2;
    let angle = field || bulge ? random() * Math.PI * 2 : Math.log(radius / GALAXY_STRUCTURE.armStart) / GALAXY_STRUCTURE.pitch + arm * Math.PI + GALAXY_STRUCTURE.armPhase;
    const spread = field || bulge ? 0 : gaussian() * (.035 + radius * .065);
    const lane = spread / (.035 + radius * .065);
    const x = Math.cos(angle) * radius - Math.sin(angle) * spread;
    const y = Math.sin(angle) * radius + Math.cos(angle) * spread;
    radius = Math.hypot(x, y); angle = Math.atan2(y, x);
    const roll = random(), dust = roll < .65, bright = roll > .97;
    const hii = !field && !bulge && regions[arm]![Math.min(13, Math.floor(radius * 11))] && random() < .4;
    const warm = !field && radius < .22;
    const color: [number, number, number] = hii ? [.90,.48,.70] : dust ? [.43,.49,.73] : warm ? colors[Math.floor(random() * 3)]! : colors[2 + Math.floor(random() * 3)]!;
    return { x, y, radius, angle, flowPhase, arm, lane, dust, color, population: field ? 'field' : bulge ? 'bulge' : 'arm', hii: Boolean(hii), phase: random() * Math.PI * 2,
      size: dust ? .6 + random() * .65 : bright ? 2.4 + random() * 2.2 : .9 + random() * 1.25,
      alpha: (dust ? .12 + random() * .16 : bright ? .7 + random() * .3 : .3 + random() * .45) * (field ? .55 : 1),
      rank: random() };
  });
}
