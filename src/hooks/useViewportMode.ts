import { useEffect, useState } from 'react';

export interface ViewportModeState {
  isMobile: boolean;
  isLandscape: boolean;
  isCoarsePointer: boolean;
  prefersReducedMotion: boolean;
  width: number;
  height: number;
}

export function detectCoarsePointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(pointer: coarse)').matches;
}

export function detectReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function detectMobileLandscape(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w <= h) return false;
  return (h <= 540 && w <= 1024) || (detectCoarsePointer() && h <= 640 && w <= 1024);
}

export function detectMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window.innerWidth;
  const h = window.innerHeight;
  return w <= 768 || detectMobileLandscape() || (detectCoarsePointer() && Math.min(w, h) <= 768);
}

function readViewportState(): ViewportModeState {
  if (typeof window === 'undefined') {
    return {
      isMobile: false,
      isLandscape: false,
      isCoarsePointer: false,
      prefersReducedMotion: false,
      width: 1280,
      height: 720,
    };
  }
  return {
    isMobile: detectMobileViewport(),
    isLandscape: detectMobileLandscape(),
    isCoarsePointer: detectCoarsePointer(),
    prefersReducedMotion: detectReducedMotion(),
    width: window.innerWidth,
    height: window.innerHeight,
  };
}

export function useViewportMode(): ViewportModeState {
  const [state, setState] = useState<ViewportModeState>(() => readViewportState());

  useEffect(() => {
    const sync = () => {
      const next = readViewportState();
      setState((prev) =>
        prev.isMobile === next.isMobile &&
        prev.isLandscape === next.isLandscape &&
        prev.isCoarsePointer === next.isCoarsePointer &&
        prev.prefersReducedMotion === next.prefersReducedMotion &&
        prev.width === next.width &&
        prev.height === next.height
          ? prev
          : next,
      );
    };

    window.addEventListener('resize', sync);
    const coarseMq = window.matchMedia?.('(pointer: coarse)');
    const motionMq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    coarseMq?.addEventListener?.('change', sync);
    motionMq?.addEventListener?.('change', sync);

    return () => {
      window.removeEventListener('resize', sync);
      coarseMq?.removeEventListener?.('change', sync);
      motionMq?.removeEventListener?.('change', sync);
    };
  }, []);

  return state;
}
