import { describe, expect, it } from 'vitest';
import {
  FIXED_DT_MS,
  FixedStepController,
  createEmptyEdgeFlags,
} from '../../src/engine/FixedStepLoop';
import { FootholdWorld, type PhysicsBody, type StepInput } from '../../src/engine/FootholdPhysics';
import type { MapData } from '../../src/types/assets';

function createTestMapData(): MapData {
  return {
    id: 900000001,
    name: 'TestMap',
    bounds: { originX: 900, originY: 560, width: 1800, height: 820 },
    footholds: [
      { id: 1, prev: 0, next: 2, x1: -800, y1: 120, x2: -200, y2: 120 },
      { id: 2, prev: 1, next: 3, x1: -200, y1: 120, x2: 200, y2: 80 },
      { id: 3, prev: 2, next: 0, x1: 200, y1: 80, x2: 500, y2: 80 },
      { id: 4, prev: 0, next: 0, x1: -500, y1: 40, x2: -100, y2: 40 },
      { id: 5, prev: 0, next: 0, x1: 450, y1: 220, x2: 800, y2: 220 },
    ],
    ladderRopes: [{ x: -300, y1: 40, y2: 120, isLadder: true }],
    portals: [],
    npcs: [],
  };
}

function simulateAtRefreshRate(hz: number, totalDurationMs: number, jumpTicksList = [10, 22, 124]) {
  const world = new FootholdWorld(createTestMapData(), 1800, 820);
  const loop = new FixedStepController();
  const body: PhysicsBody = {
    x: -340,
    y: 120,
    vx: 0,
    vy: 0,
    facing: 1,
    onGround: true,
    footholdId: 1,
    onLadder: null,
    dropThroughUntil: 0,
    ladderCooldownUntil: 0,
    airJumpsUsed: 0,
    airborneMs: 0,
    jumpedAirborne: false,
  };

  // Trigger edges just before the target fixed substep executes
  const jumpTicks = new Set(jumpTicksList);
  const consumedJumpTicks = new Set<number>();
  let minY = body.y;
  let elapsed = 0;
  let lastSubsteps = 0;
  let tickIndex = 0;
  const frameMs = 1000 / hz;

  while (elapsed + 1e-9 < totalDurationMs) {
    elapsed += frameMs;
    const nextTickReady = Math.floor((loop.simTimeMs + loop.accumulatorMs + frameMs) / FIXED_DT_MS + 1e-6) - 1;
    const shouldJump = Array.from(jumpTicks).some(
      (t) => t <= nextTickReady && !consumedJumpTicks.has(t),
    );
    for (const t of jumpTicks) {
      if (t <= nextTickReady) consumedJumpTicks.add(t);
    }

    loop.pushEdges({
      ...createEmptyEdgeFlags(),
      jumpJustPressed: shouldJump,
    });

    const res = loop.advance(frameMs, (dtSec, _dtMs, simTimeMs, edges) => {
      const t = tickIndex++;
      const input: StepInput = {
        left: false,
        right: t < 150,
        up: t >= 170 && t < 230,
        down: t >= 120 && t < 140,
        jumpJustPressed: edges.jumpJustPressed,
        canDoubleJump: true,
      };
      world.stepBody(body, input, dtSec, simTimeMs);
      if (body.y < minY) minY = body.y;
    });
    lastSubsteps = res.substeps;
  }

  return {
    substepsExecuted: tickIndex,
    lastSubsteps,
    x: body.x,
    y: body.y,
    vx: body.vx,
    vy: body.vy,
    onGround: body.onGround,
    footholdId: body.footholdId,
    minY,
  };
}

describe('FixedStepController & cross-refresh-rate physics determinism', () => {
  it('matches Stage 2 60Hz baseline snapshot exactly', () => {
    const durationMs = 240 * FIXED_DT_MS;
    const r60 = simulateAtRefreshRate(60, durationMs, [10, 22, 125]);
    expect(r60.substepsExecuted).toBe(240);
    expect(r60.x).toBeCloseTo(44.4375, 6);
    expect(r60.y).toBeCloseTo(95.55625, 6);
    expect(r60.minY).toBeCloseTo(-31.933333, 6);
    expect(r60.footholdId).toBe(2);
  });

  it('produces identical trajectories across 30Hz, 60Hz, 120Hz, and 144Hz', () => {
    const durationMs = 240 * FIXED_DT_MS; // exact 4000ms = 240 fixed ticks
    const r60 = simulateAtRefreshRate(60, durationMs);
    const r30 = simulateAtRefreshRate(30, durationMs);
    const r120 = simulateAtRefreshRate(120, durationMs);
    const r144 = simulateAtRefreshRate(144, durationMs);

    expect(r60.substepsExecuted).toBe(240);

    for (const other of [r30, r120, r144]) {
      expect(other.substepsExecuted).toBe(r60.substepsExecuted);
      expect(other.x).toBe(r60.x);
      expect(other.y).toBe(r60.y);
      expect(other.vx).toBe(r60.vx);
      expect(other.vy).toBe(r60.vy);
      expect(other.onGround).toBe(r60.onGround);
      expect(other.footholdId).toBe(r60.footholdId);
      expect(other.minY).toBe(r60.minY);
    }
  });

  it('buffers edge inputs across 0-substep 144Hz frames and fires once on multi-substep 30Hz frames', () => {
    const loop = new FixedStepController();
    // 144Hz frame (~6.94ms) -> 0 substeps, edge must stay buffered
    loop.pushEdges({ ...createEmptyEdgeFlags(), jumpJustPressed: true, expressionJustPressed: 'smile' });
    const f1 = loop.advance(6.94, () => {
      throw new Error('should not substep yet');
    });
    expect(f1.substeps).toBe(0);
    expect(f1.alpha).toBeCloseTo(6.94 / FIXED_DT_MS, 5);

    // Next 144Hz frame pushes past 16.67ms -> consumes buffered edge once
    let fired = 0;
    let seenExpr: string | null = null;
    const f2 = loop.advance(10.5, (_dt, _ms, _t, edges) => {
      if (edges.jumpJustPressed) fired += 1;
      seenExpr = edges.expressionJustPressed;
    });
    expect(f2.substeps).toBe(1);
    expect(fired).toBe(1);
    expect(seenExpr).toBe('smile');

    // 30Hz frame (33.34ms) -> 2 substeps, edge fires ONLY on substep 0
    loop.pushEdges({ ...createEmptyEdgeFlags(), attackJustPressed: true });
    const attackFlags: boolean[] = [];
    const f3 = loop.advance(33.4, (_dt, _ms, _t, edges) => {
      attackFlags.push(edges.attackJustPressed);
    });
    expect(f3.substeps).toBe(2);
    expect(attackFlags).toEqual([true, false]);
  });
});
