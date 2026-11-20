import { createGalaxyBackdrop } from '../../visuals/galaxy/backdrop.ts';
import type { Scene } from '../../engine/contracts.ts';

export function createScene(): Scene { return createGalaxyBackdrop(); }
