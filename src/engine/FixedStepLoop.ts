import type { FaceExpression } from '../types/game';

export const FIXED_DT_MS = 1000 / 60;
export const FIXED_DT_SEC = 1 / 60;
export const MAX_FRAME_MS = 50;
export const MAX_SUBSTEPS = 4;

export interface EdgeInputFlags {
  jumpJustPressed: boolean;
  attackJustPressed: boolean;
  skillJustPressed: boolean;
  teleportJustPressed: boolean;
  portalJustPressed: boolean;
  sitJustPressed: boolean;
  expressionJustPressed: FaceExpression | null;
}

export function createEmptyEdgeFlags(): EdgeInputFlags {
  return {
    jumpJustPressed: false,
    attackJustPressed: false,
    skillJustPressed: false,
    teleportJustPressed: false,
    portalJustPressed: false,
    sitJustPressed: false,
    expressionJustPressed: null,
  };
}

/**
 * Deterministic 60Hz fixed-timestep accumulator with monotonic simulation clock
 * and edge-input buffering.
 *
 * - Latched one-shot inputs (jump, attack, skill, teleport, portal, sit, expression)
 *   survive 0-substep frames on 120Hz/144Hz displays and are consumed exactly once
 *   on the first substep that executes.
 * - Substep count per frame is capped at MAX_SUBSTEPS to prevent spiral-of-death lag.
 */
export class FixedStepController {
  simTimeMs = 0;
  accumulatorMs = 0;
  private pendingEdges: EdgeInputFlags = createEmptyEdgeFlags();

  pushEdges(edges: EdgeInputFlags): void {
    this.pendingEdges.jumpJustPressed ||= edges.jumpJustPressed;
    this.pendingEdges.attackJustPressed ||= edges.attackJustPressed;
    this.pendingEdges.skillJustPressed ||= edges.skillJustPressed;
    this.pendingEdges.teleportJustPressed ||= edges.teleportJustPressed;
    this.pendingEdges.portalJustPressed ||= edges.portalJustPressed;
    this.pendingEdges.sitJustPressed ||= edges.sitJustPressed;
    if (edges.expressionJustPressed) {
      this.pendingEdges.expressionJustPressed = edges.expressionJustPressed;
    }
  }

  clearPendingEdges(): void {
    this.pendingEdges = createEmptyEdgeFlags();
  }

  advance(
    rawDeltaMs: number,
    onSubstep: (
      dtSec: number,
      dtMs: number,
      simTimeMs: number,
      edges: EdgeInputFlags,
    ) => boolean | void,
  ): { substeps: number; alpha: number; simTimeMs: number } {
    const frameMs = Math.max(0, Math.min(MAX_FRAME_MS, Number.isFinite(rawDeltaMs) ? rawDeltaMs : 0));
    this.accumulatorMs += frameMs;

    let substeps = 0;
    while (this.accumulatorMs + 1e-6 >= FIXED_DT_MS && substeps < MAX_SUBSTEPS) {
      this.accumulatorMs = Math.max(0, this.accumulatorMs - FIXED_DT_MS);
      this.simTimeMs += FIXED_DT_MS;

      const edges = substeps === 0 ? this.pendingEdges : createEmptyEdgeFlags();
      if (substeps === 0) {
        this.pendingEdges = createEmptyEdgeFlags();
      }
      substeps++;

      const keepGoing = onSubstep(FIXED_DT_SEC, FIXED_DT_MS, this.simTimeMs, edges);
      if (keepGoing === false) {
        this.accumulatorMs = 0;
        break;
      }
    }

    // Clamp excess backlog after hitting MAX_SUBSTEPS so slow frames recover cleanly
    if (this.accumulatorMs > FIXED_DT_MS * MAX_SUBSTEPS) {
      this.accumulatorMs = FIXED_DT_MS;
    }

    const alpha = Math.max(0, Math.min(1, this.accumulatorMs / FIXED_DT_MS));
    return { substeps, alpha, simTimeMs: this.simTimeMs };
  }
}
