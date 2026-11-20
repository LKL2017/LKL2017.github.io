import type { Viewport } from '../../engine/contracts.ts';
import { GALAXY_FLOW, GALAXY_STRUCTURE, type GalaxyStar } from './galaxy.ts';
import type { StarfieldSettings } from './settings.ts';

/** Both scenes draw the same seeded sky; a scene's own seed only varies its local actors. */
export const GALAXY_SEED = 20261116;
export interface GalaxyProjection { width: number; height: number; centerX: number; centerY: number; radius: number; axisRatio: number }
export interface ArmPosition { x: number; y: number; radius: number; angle: number; phase: number }
export const fract = (value: number) => value - Math.floor(value);

export function galaxyProjection(viewport: Pick<Viewport, 'width' | 'height' | 'mobile'>, settings: Pick<StarfieldSettings, 'inclinationDegrees' | 'galaxyScale'>): GalaxyProjection {
  const { width, height, mobile } = viewport;
  // Match the original Float32 center uniforms before deriving its cover radius.
  const centerX = Math.fround(width * .5), centerY = Math.fround(height * (mobile ? .48 : .51));
  const axisRatio = Math.cos(settings.inclinationDegrees * Math.PI / 180);
  const radius = Math.hypot(Math.max(centerX, width - centerX), Math.max(centerY, height - centerY) / axisRatio) / .95 * settings.galaxyScale;
  return { width, height, centerX, centerY, radius, axisRatio };
}

/** CPU equivalent of STAR_VERTEX's arm path, including its deterministic lateral lane. */
export function armPosition(arm: number, lane: number, phase: number): ArmPosition {
  const radius = GALAXY_STRUCTURE.armStart + Math.pow(Math.max(0, phase), GALAXY_FLOW.radialPower) * GALAXY_FLOW.radialSpan;
  const angle = Math.log(radius / GALAXY_STRUCTURE.armStart) / GALAXY_STRUCTURE.pitch + arm * Math.PI + GALAXY_STRUCTURE.armPhase;
  const c = Math.cos(angle), s = Math.sin(angle), spread = lane * (.035 + radius * .065);
  return { x: c * radius - s * spread, y: s * radius + c * spread, radius, angle, phase };
}
export function sampleArmStar(star: GalaxyStar, flowPhase: number): ArmPosition {
  return armPosition(star.arm, star.lane, fract(star.flowPhase + flowPhase * (.85 + star.rank * .30)));
}
export function projectArm(point: Pick<ArmPosition, 'x' | 'y'>, projection: GalaxyProjection) {
  return { x: projection.centerX + point.x * projection.radius, y: projection.centerY + point.y * projection.axisRatio * projection.radius };
}
