import { createGalaxyBackdrop } from '../../visuals/galaxy/backdrop.ts';
import type { Scene } from '../../engine/contracts.ts';

export function createScene(): Scene { return createGalaxyBackdrop(); }

export function createGalaxyScene(): Scene {
  const galaxy = createGalaxyBackdrop();
  return {
    ...galaxy,
    sample(frame) { galaxy.sample({ ...frame, q: 1, scrollDriven: true }); },
  };
}
