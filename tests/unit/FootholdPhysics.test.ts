import { describe, expect, it } from 'vitest';
import { FootholdWorld, type PhysicsBody, type StepInput } from '../../src/engine/FootholdPhysics';
import type { MapData } from '../../src/types/assets';

function createTestMapData(): MapData {
  return {
    id: 900000001,
    name: 'TestMap',
    bounds: { originX: 900, originY: 560, width: 1800, height: 820 },
    footholds: [
      { id: 1, prev: 0, next: 2, x1: -800, y1: 120, x2: -200, y2: 120 },
      { id: 2, prev: 1, next: 3, x1: -200, y1: 120, x2: 200, y2: 80 }, // slope up
      { id: 3, prev: 2, next: 0, x1: 200, y1: 80, x2: 500, y2: 80 },
      // Cliff drop between 500 and 600, lower platform below
      { id: 4, prev: 0, next: 0, x1: -500, y1: 40, x2: -100, y2: 40 }, // upper platform (80px above y=120, reachable in 1 jump)
      { id: 5, prev: 0, next: 0, x1: 450, y1: 220, x2: 800, y2: 220 }, // lowest floor under cliff
    ],
    ladderRopes: [
      { x: -300, y1: 40, y2: 120, isLadder: true },
    ],
    portals: [],
    npcs: [],
  };
}

function makeBody(overrides: Partial<PhysicsBody> = {}): PhysicsBody {
  return {
    x: -400,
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
    ...overrides,
  };
}

const IDLE_INPUT: StepInput = {
  left: false,
  right: false,
  up: false,
  down: false,
  jumpJustPressed: false,
  canDoubleJump: false,
};

describe('FootholdPhysics', () => {
  const world = new FootholdWorld(createTestMapData(), 1800, 820);
  const dt = 1 / 60;
  const dtMs = 1000 / 60;

  it('accelerates, decelerates, and clamps at map boundaries', () => {
    const body = makeBody({ x: 760, y: 220, footholdId: 5 });
    let nowMs = 0;

    // Accelerate right
    for (let i = 0; i < 30; i++) {
      nowMs += dtMs;
      world.stepBody(body, { ...IDLE_INPUT, right: true }, dt, nowMs);
    }
    expect(body.vx).toBe(165);
    expect(body.x).toBeLessThanOrEqual(world.bounds.maxX - 20);
    expect(body.x).toBe(780);

    // Decelerate to stop
    for (let i = 0; i < 20; i++) {
      nowMs += dtMs;
      world.stepBody(body, IDLE_INPUT, dt, nowMs);
    }
    expect(body.vx).toBe(0);
  });

  it('follows slopes across prev/next foothold seams and falls off cliff edges', () => {
    const body = makeBody({ x: -240, y: 120, footholdId: 1 });
    let nowMs = 0;

    // Walk across fh 1 -> fh 2 (slope) -> fh 3 -> cliff past x=500
    let crossedSlope = false;
    let walkedOffCliff = false;
    for (let i = 0; i < 300; i++) {
      nowMs += dtMs;
      world.stepBody(body, { ...IDLE_INPUT, right: true }, dt, nowMs);
      if (body.footholdId === 2) {
        crossedSlope = true;
        const expectedY = world.getFootholdY(world.footholdsById.get(2)!, body.x);
        expect(body.y).toBeCloseTo(expectedY, 6);
      }
      if (body.x > 502 && !body.onGround) {
        walkedOffCliff = true;
        break;
      }
    }
    expect(crossedSlope).toBe(true);
    expect(walkedOffCliff).toBe(true);
    expect(body.footholdId).toBeNull();
  });

  it('jumps through upper platforms from below and lands on top surface when descending', () => {
    const body = makeBody({ x: -350, y: 120, footholdId: 1 });
    let nowMs = 0;

    // Jump up from y=120 toward upper platform at y=40
    nowMs += dtMs;
    const jRes = world.stepBody(body, { ...IDLE_INPUT, jumpJustPressed: true }, dt, nowMs);
    expect(jRes.jumped).toBe(true);
    expect(body.onGround).toBe(false);

    let passedAboveUpper = false;
    let landedOnUpper = false;
    for (let i = 0; i < 90; i++) {
      nowMs += dtMs;
      const stepRes = world.stepBody(body, IDLE_INPUT, dt, nowMs);
      if (body.y < 40) passedAboveUpper = true;
      if (stepRes.landed && body.footholdId === 4) {
        landedOnUpper = true;
        break;
      }
    }
    expect(passedAboveUpper).toBe(true);
    expect(landedOnUpper).toBe(true);
    expect(body.y).toBe(40);
  });

  it('handles down+jump drop-through when lower foothold exists and blocks drop-through on bottom floor', () => {
    // Upper platform at y=40 has foothold 1 below it
    const upperBody = makeBody({ x: -350, y: 40, footholdId: 4 });
    let nowMs = 100;
    const dropRes = world.stepBody(
      upperBody,
      { ...IDLE_INPUT, down: true, jumpJustPressed: true },
      dt,
      nowMs,
    );
    expect(dropRes.jumped).toBe(true);
    expect(upperBody.onGround).toBe(false);
    expect(upperBody.dropThroughUntil).toBeGreaterThan(nowMs);

    for (let i = 0; i < 80; i++) {
      nowMs += dtMs;
      world.stepBody(upperBody, IDLE_INPUT, dt, nowMs);
      if (upperBody.onGround) break;
    }
    expect(upperBody.onGround).toBe(true);
    expect(upperBody.footholdId).toBe(1);
    expect(upperBody.y).toBe(120);

    // Bottom floor has no foothold below it
    const bottomBody = makeBody({ x: 650, y: 220, footholdId: 5 });
    const blockedRes = world.stepBody(
      bottomBody,
      { ...IDLE_INPUT, down: true, jumpJustPressed: true },
      dt,
      nowMs,
    );
    expect(blockedRes.jumped).toBe(false);
    expect(bottomBody.onGround).toBe(true);
    expect(bottomBody.footholdId).toBe(5);
  });

  it('attaches to ladder, climbs to top platform, climbs down to detach, and supports jump-off cooldown', () => {
    const body = makeBody({ x: -295, y: 120, footholdId: 1 });
    let nowMs = 0;

    // Attach from bottom & climb to top
    nowMs += dtMs;
    const attachRes = world.stepBody(body, { ...IDLE_INPUT, up: true }, dt, nowMs);
    expect(attachRes.ladderAttached).toBe(true);
    expect(body.onLadder).not.toBeNull();
    expect(body.x).toBe(-300);

    for (let i = 0; i < 120; i++) {
      nowMs += dtMs;
      world.stepBody(body, { ...IDLE_INPUT, up: true }, dt, nowMs);
      if (body.onGround) break;
    }
    expect(body.onLadder).toBeNull();
    expect(body.onGround).toBe(true);
    expect(body.footholdId).toBe(4);
    expect(body.y).toBe(40);

    // Wait out ladder cooldown, then attach from top going down and climb to bottom
    nowMs += 300;
    const downAttach = world.stepBody(body, { ...IDLE_INPUT, down: true }, dt, nowMs);
    expect(downAttach.ladderAttached).toBe(true);
    expect(body.onLadder).not.toBeNull();

    for (let i = 0; i < 120; i++) {
      nowMs += dtMs;
      world.stepBody(body, { ...IDLE_INPUT, down: true }, dt, nowMs);
      if (!body.onLadder) break;
    }
    expect(body.onLadder).toBeNull();
    expect(body.y).toBe(120);

    // Jump off ladder with left+jump and verify cooldown blocks immediate re-attach
    nowMs += 300;
    world.stepBody(body, { ...IDLE_INPUT, up: true }, dt, nowMs);
    expect(body.onLadder).not.toBeNull();
    nowMs += dtMs;
    const jumpOff = world.stepBody(
      body,
      { ...IDLE_INPUT, right: true, up: true, jumpJustPressed: true },
      dt,
      nowMs,
    );
    expect(jumpOff.jumped).toBe(true);
    expect(body.onLadder).toBeNull();
    expect(body.ladderCooldownUntil).toBeGreaterThan(nowMs);

    nowMs += dtMs;
    const immediateReattach = world.stepBody(body, { ...IDLE_INPUT, up: true }, dt, nowMs);
    expect(immediateReattach.ladderAttached).toBeUndefined();
    expect(body.onLadder).toBeNull();
  });

  it('limits thief double jump to 1 per airtime and resets on landing', () => {
    const body = makeBody({ x: -500, y: 120, footholdId: 1 });
    let nowMs = 0;

    // Initial jump
    nowMs += dtMs;
    world.stepBody(body, { ...IDLE_INPUT, jumpJustPressed: true, canDoubleJump: true }, dt, nowMs);
    expect(body.airJumpsUsed).toBe(0);

    // First air jump succeeds
    nowMs += dtMs * 5;
    const dj1 = world.stepBody(
      body,
      { ...IDLE_INPUT, right: true, jumpJustPressed: true, canDoubleJump: true },
      dt,
      nowMs,
    );
    expect(dj1.doubleJumped).toBe(true);
    expect(body.airJumpsUsed).toBe(1);

    // Second air jump in same airtime is blocked
    nowMs += dtMs * 5;
    const dj2 = world.stepBody(
      body,
      { ...IDLE_INPUT, right: true, jumpJustPressed: true, canDoubleJump: true },
      dt,
      nowMs,
    );
    expect(dj2.doubleJumped).toBe(false);
    expect(body.airJumpsUsed).toBe(1);

    // Land -> resets airJumpsUsed
    for (let i = 0; i < 120; i++) {
      nowMs += dtMs;
      world.stepBody(body, { ...IDLE_INPUT, canDoubleJump: true }, dt, nowMs);
      if (body.onGround) break;
    }
    expect(body.onGround).toBe(true);
    expect(body.airJumpsUsed).toBe(0);
  });

  it('rescues body falling past maxY + 260', () => {
    const body = makeBody({ x: 600, y: 600, vy: 500, onGround: false, footholdId: null });
    const nowMs = dtMs;
    world.stepBody(body, IDLE_INPUT, dt, nowMs);
    expect(body.onGround).toBe(true);
    expect(body.vy).toBe(0);
    expect(body.y).toBe(220);
  });

  it('matches 60Hz deterministic regression baseline snapshot', () => {
    const body = makeBody({ x: -340, y: 120, footholdId: 1 });
    let nowMs = 0;
    let minY = body.y;

    for (let tick = 0; tick < 240; tick++) {
      nowMs += dtMs;
      const input: StepInput = {
        left: false,
        right: tick < 150,
        up: tick >= 170 && tick < 230,
        down: tick >= 120 && tick < 140,
        jumpJustPressed: tick === 10 || tick === 22 || tick === 125,
        canDoubleJump: true,
      };
      world.stepBody(body, input, dt, nowMs);
      if (body.y < minY) minY = body.y;
    }

    expect({
      x: Number(body.x.toFixed(6)),
      y: Number(body.y.toFixed(6)),
      vx: Number(body.vx.toFixed(6)),
      vy: Number(body.vy.toFixed(6)),
      onGround: body.onGround,
      footholdId: body.footholdId,
      minY: Number(minY.toFixed(6)),
    }).toMatchInlineSnapshot(`
      {
        "footholdId": 2,
        "minY": -31.933333,
        "onGround": true,
        "vx": 0,
        "vy": 0,
        "x": 44.4375,
        "y": 95.55625,
      }
    `);
  });
});
