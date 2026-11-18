/** Galaxy-plane layout inspired by guinetik/gcanvas's logarithmic arms.
 * All randomness is local to the scene seed; geometry does not depend on viewport or loading order. */
export const GALAXY_STRUCTURE = { armStart: .065, pitch: .31, armPhase: .72 } as const;
export interface GalaxyStar { population: 'arm' | 'bulge' | 'field'; hii: boolean; x: number; y: number; radius: number; angle: number; size: number; phase: number; color: [number, number, number]; alpha: number; dust: boolean; rank: number }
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
    let radius = field ? Math.sqrt(random()) * 1.5 : bulge ? .025 + Math.pow(random(), 1.7) * .23 : .065 + Math.pow(random(), .82) * 1.12;
    const arm = i % 2;
    let angle = field || bulge ? random() * Math.PI * 2 : Math.log(radius / GALAXY_STRUCTURE.armStart) / GALAXY_STRUCTURE.pitch + arm * Math.PI + GALAXY_STRUCTURE.armPhase;
    const spread = field || bulge ? 0 : gaussian() * (.035 + radius * .065);
    const x = Math.cos(angle) * radius - Math.sin(angle) * spread;
    const y = Math.sin(angle) * radius + Math.cos(angle) * spread;
    radius = Math.hypot(x, y); angle = Math.atan2(y, x);
    const roll = random(), dust = roll < .65, bright = roll > .97;
    const hii = !field && !bulge && regions[arm]![Math.min(13, Math.floor(radius * 11))] && random() < .4;
    const warm = !field && radius < .22;
    const color: [number, number, number] = hii ? [.90,.48,.70] : dust ? [.43,.49,.73] : warm ? colors[Math.floor(random() * 3)]! : colors[2 + Math.floor(random() * 3)]!;
    return { x, y, radius, angle, dust, color, population: field ? 'field' : bulge ? 'bulge' : 'arm', hii: Boolean(hii), phase: random() * Math.PI * 2,
      size: dust ? .6 + random() * .65 : bright ? 2.4 + random() * 2.2 : .9 + random() * 1.25,
      alpha: (dust ? .12 + random() * .16 : bright ? .7 + random() * .3 : .3 + random() * .45) * (field ? .55 : 1),
      rank: random() };
  });
}
/** Arm-only density (R) and local HII membership (G). Field and bulge stars
 * do not flood the cloud mask or overwhelm outer arms during normalization. */
export function densityMap(stars: readonly GalaxyStar[], size = 96): Uint8Array {
  let grid = new Float32Array(size * size * 2);
  for (const star of stars) {
    if (star.population !== 'arm') continue;
    const x = Math.floor((star.x / 1.5 * .5 + .5) * size);
    const y = Math.floor((star.y / 1.5 * .5 + .5) * size);
    if (x >= 0 && x < size && y >= 0 && y < size) {
      const i = (y * size + x) * 2;
      // Compensate gently for the smaller area occupied by the inner arms.
      const weight = .18 + star.radius;
      grid[i]! += weight;
      if (star.hii) grid[i + 1]! += weight;
    }
  }
  for (let pass = 0; pass < 3; pass++) {
    const next = new Float32Array(grid.length);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let density = 0, hii = 0, samples = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && nx < size && ny >= 0 && ny < size) {
          const i = (ny * size + nx) * 2;
          density += grid[i]!; hii += grid[i + 1]!; samples++;
        }
      }
      const i = (y * size + x) * 2;
      next[i] = density / samples; next[i + 1] = hii / samples;
    }
    grid = next;
  }
  let max = 1;
  for (let i = 0; i < grid.length; i += 2) max = Math.max(max, grid[i]!);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = Math.round(grid[i * 2]! / max * 255);
    data[i * 4 + 1] = Math.round(grid[i * 2 + 1]! / max * 255);
    data[i * 4 + 2] = 0; data[i * 4 + 3] = 255;
  }
  return data;
}
