import type { Quality, Viewport } from './contracts.ts';

export function measureViewport(width: number, height: number, deviceDensity: number, quality: Quality, imagePixels = 0, compositionSurfaces: 1 | 3 = 3): Viewport {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const mobile = w <= 700;
  const pixelBudget = mobile ? 4_000_000 : 12_000_000;
  const deviceCap = Math.min(
    Number.isFinite(deviceDensity) && deviceDensity > 0 ? deviceDensity : 1,
    quality === 'economy' ? 1 : 1.5,
  );
  // Keep the cache allowance independent of currently loaded assets so scene
  // regeneration cannot feed back into its own resolution. Large viewports
  // retain at least a quarter of the budget for source material.
  const targetDensity = Math.min(deviceCap, Math.sqrt(pixelBudget * .75 / (w * h * compositionSurfaces)) * .99);
  const textureBudget = Math.max(65536, Math.floor(pixelBudget - w * h * compositionSurfaces * (targetDensity / .99) ** 2));
  // Reserve shared composition surfaces only when the manifest has transitions.
  const density = Math.min(
    deviceCap,
    Math.sqrt(Math.max(1, pixelBudget - imagePixels) / (w * h * compositionSurfaces)) * 0.99,
  );
  return { width: w, height: h, density, mobile, pixelBudget, textureBudget };
}
