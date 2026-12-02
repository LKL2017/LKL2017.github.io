import type { Foothold, LadderRope, MapData } from '../types/assets';

export interface WorldBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  originX: number;
  originY: number;
  imgWidth: number;
  imgHeight: number;
}

export interface PhysicsBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: -1 | 1; // -1 = left (default Maple sprite faces left), 1 = right
  onGround: boolean;
  footholdId: number | null;
  onLadder: LadderRope | null;
  dropThroughUntil: number;
  ladderCooldownUntil?: number;
  airJumpsUsed: number;
  airborneMs?: number;
  jumpedAirborne?: boolean;
}

export interface StepInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jumpJustPressed: boolean;
  canDoubleJump: boolean;
}

export interface StepResult {
  jumped: boolean;
  doubleJumped: boolean;
  landed: boolean;
  ladderAttached?: boolean;
}

const WALK_SPEED = 165; // px/sec (classic 079 Maple feel)
const GROUND_ACCEL = 1600; // px/sec^2
const GROUND_DECEL = 1900; // px/sec^2
const GRAVITY = 1380; // px/sec^2
const JUMP_VELOCITY = -545;
const DOUBLE_JUMP_VX = 330;
const DOUBLE_JUMP_VY = -310;
const MAX_FALL_SPEED = 670;
const CLIMB_SPEED = 125;

export class FootholdWorld {
  readonly footholdsById = new Map<number, Foothold>();
  readonly walkable: Foothold[] = [];
  readonly ladders: LadderRope[] = [];
  readonly bounds: WorldBounds;

  constructor(mapData: MapData, imgWidth: number, imgHeight: number) {
    const rawList: Foothold[] = Array.isArray(mapData.footholds)
      ? mapData.footholds
      : Object.values(mapData.footholds || {});

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const fh of rawList) {
      // Normalize so x1 <= x2 for walkable segments
      const isWall = Math.abs(fh.x2 - fh.x1) < 1;
      const seg: Foothold =
        !isWall && fh.x1 > fh.x2
          ? { ...fh, x1: fh.x2, y1: fh.y2, x2: fh.x1, y2: fh.y1 }
          : { ...fh };

      this.footholdsById.set(seg.id, seg);
      if (!isWall) {
        this.walkable.push(seg);
      }
      minX = Math.min(minX, seg.x1, seg.x2);
      maxX = Math.max(maxX, seg.x1, seg.x2);
      minY = Math.min(minY, seg.y1, seg.y2);
      maxY = Math.max(maxY, seg.y1, seg.y2);
    }

    if (!Number.isFinite(minX)) {
      minX = -600;
      maxX = 600;
      minY = -300;
      maxY = 300;
    }

    this.walkable.sort((a, b) => a.x1 - b.x1);
    this.ladders = (mapData.ladderRopes ?? []).map((lr) => ({
      x: lr.x,
      y1: Math.min(lr.y1, lr.y2),
      y2: Math.max(lr.y1, lr.y2),
      isLadder: lr.isLadder ?? true,
    }));

    const mm = mapData.miniMapMeta ?? mapData.miniMap;
    const originX =
      mapData.bounds?.originX ??
      (mm ? mm.centerX : -minX + 60);
    const originY =
      mapData.bounds?.originY ??
      (mm ? mm.centerY : -minY + 120);

    this.bounds = {
      minX,
      maxX,
      minY,
      maxY,
      originX,
      originY,
      imgWidth: imgWidth || mapData.bounds?.width || mm?.width || Math.max(1200, maxX - minX + 120),
      imgHeight: imgHeight || mapData.bounds?.height || mm?.height || Math.max(800, maxY - minY + 240),
    };
  }

  worldToPixel(wx: number, wy: number): { x: number; y: number } {
    return {
      x: wx + this.bounds.originX,
      y: wy + this.bounds.originY,
    };
  }

  getFootholdY(fh: Foothold, x: number): number {
    if (Math.abs(fh.x2 - fh.x1) < 0.001) return fh.y1;
    const t = Math.max(0, Math.min(1, (x - fh.x1) / (fh.x2 - fh.x1)));
    return fh.y1 + (fh.y2 - fh.y1) * t;
  }

  findSpawnPoint(mapData: MapData): { x: number; y: number; footholdId: number | null } {
    // Prefer a spawn portal 'sp' near the horizontal center of the map
    const center = (this.bounds.minX + this.bounds.maxX) / 2;
    const spPortals = (mapData.portals ?? []).filter((p) => p.portalName === 'sp');
    if (spPortals.length > 0) {
      spPortals.sort((a, b) => Math.abs(a.x - center) - Math.abs(b.x - center));
      const p = spPortals[0];
      const below = this.findFootholdBelow(p.x, p.y - 20);
      if (below) {
        return { x: p.x, y: below.y, footholdId: below.fh.id };
      }
      return { x: p.x, y: p.y, footholdId: null };
    }
    const mid = this.findFootholdBelow(center, this.bounds.minY - 50);
    if (mid) return { x: center, y: mid.y, footholdId: mid.fh.id };
    if (this.walkable.length > 0) {
      const fh = this.walkable[Math.floor(this.walkable.length / 2)];
      return { x: (fh.x1 + fh.x2) / 2, y: (fh.y1 + fh.y2) / 2, footholdId: fh.id };
    }
    return { x: 0, y: 0, footholdId: null };
  }

  findFootholdBelow(
    x: number,
    y: number,
    ignoreId?: number | null,
  ): { fh: Foothold; y: number } | null {
    let best: { fh: Foothold; y: number } | null = null;
    for (const fh of this.walkable) {
      if (ignoreId !== undefined && ignoreId !== null && fh.id === ignoreId) continue;
      if (x < fh.x1 - 1 || x > fh.x2 + 1) continue;
      const fy = this.getFootholdY(fh, x);
      if (fy >= y - 4 && (!best || fy < best.y)) {
        best = { fh, y: fy };
      }
    }
    return best;
  }

  findFootholdAbove(
    x: number,
    y: number,
    maxDist = 230,
  ): { fh: Foothold; y: number } | null {
    let best: { fh: Foothold; y: number } | null = null;
    for (const fh of this.walkable) {
      if (x < fh.x1 - 1 || x > fh.x2 + 1) continue;
      const fy = this.getFootholdY(fh, x);
      if (fy <= y - 12 && fy >= y - maxDist && (!best || fy > best.y)) {
        best = { fh, y: fy };
      }
    }
    return best;
  }

  /**
   * Pick nice flat platforms for AI nostalgia bots to sit or stroll on.
   */
  sampleFlatSpots(count: number): { x: number; y: number; fh: Foothold }[] {
    const candidates = this.walkable.filter(
      (fh) => fh.x2 - fh.x1 >= 60 && Math.abs(fh.y2 - fh.y1) <= 12,
    );
    const pool = candidates.length > 0 ? candidates : this.walkable;
    if (pool.length === 0) return [];

    const results: { x: number; y: number; fh: Foothold }[] = [];
    // Spread across the middle 70% of the map for lively central towns
    const span = this.bounds.maxX - this.bounds.minX;
    const midMin = this.bounds.minX + span * 0.15;
    const midMax = this.bounds.maxX - span * 0.15;
    const central = pool.filter((fh) => fh.x1 >= midMin && fh.x2 <= midMax);
    const source = central.length >= count ? central : pool;

    for (let i = 0; i < count; i++) {
      const idx = Math.floor(((i + 0.5) / count) * source.length + (Math.random() - 0.5) * 3);
      const fh = source[Math.max(0, Math.min(source.length - 1, idx))];
      const t = 0.25 + Math.random() * 0.5;
      const x = fh.x1 + (fh.x2 - fh.x1) * t;
      results.push({ x, y: this.getFootholdY(fh, x), fh });
    }
    return results;
  }

  stepBody(body: PhysicsBody, input: StepInput, dt: number, nowMs: number): StepResult {
    const res: StepResult = { jumped: false, doubleJumped: false, landed: false };
    const clampedDt = Math.min(dt, 0.05);

    // 1. Ladder / Rope attachment check
    if (!body.onLadder && nowMs >= (body.ladderCooldownUntil ?? 0) && (input.up || input.down)) {
      const goingDown = input.down && !input.up;
      const ladder = this.findNearbyLadder(body.x, body.y, goingDown);
      if (ladder) {
        body.onLadder = ladder;
        body.x = ladder.x;
        // Nudge inside [y1+4, y2-2] on attach so the player never immediately detaches on the attach frame
        if (goingDown && body.y < ladder.y1 + 4) {
          body.y = Math.min(ladder.y2 - 2, ladder.y1 + 4);
        } else if (!goingDown && body.y > ladder.y2 - 2) {
          body.y = Math.max(ladder.y1 + 4, ladder.y2 - 2);
        }
        body.vx = 0;
        body.vy = 0;
        body.onGround = false;
        body.footholdId = null;
        body.airJumpsUsed = 0;
        body.airborneMs = 0;
        body.jumpedAirborne = false;
        res.ladderAttached = true;
      }
    }

    // 2. Ladder / Rope movement
    if (body.onLadder) {
      const lr = body.onLadder;
      if (input.jumpJustPressed && (input.left || input.right)) {
        body.onLadder = null;
        body.facing = input.left ? -1 : 1;
        body.vx = body.facing * WALK_SPEED;
        body.vy = JUMP_VELOCITY * 0.85;
        body.ladderCooldownUntil = nowMs + 220;
        body.airborneMs = 0;
        body.jumpedAirborne = true;
        res.jumped = true;
        return res;
      }
      if (input.up) body.y -= CLIMB_SPEED * clampedDt;
      if (input.down) body.y += CLIMB_SPEED * clampedDt;

      // Reached top of ladder -> step onto platform
      if (input.up && body.y <= lr.y1) {
        body.y = lr.y1;
        body.onLadder = null;
        body.ladderCooldownUntil = nowMs + 180;
        const landing = this.findFootholdBelow(body.x, body.y - 10);
        if (landing && Math.abs(landing.y - body.y) < 28) {
          body.y = landing.y;
          body.onGround = true;
          body.footholdId = landing.fh.id;
          body.airJumpsUsed = 0;
          body.airborneMs = 0;
          body.jumpedAirborne = false;
        }
      } else if (input.down && body.y >= lr.y2) {
        body.y = lr.y2;
        body.onLadder = null;
        body.vy = 0;
        body.ladderCooldownUntil = nowMs + 180;
        body.airborneMs = 0;
        body.jumpedAirborne = false;
      }
      return res;
    }

    // 3. Horizontal movement
    if (body.onGround) {
      if (input.down && !input.up) {
        // Crouching (prone): stay planted instead of walking sideways, while still allowing Down+Jump drop-through
        const decel = GROUND_DECEL * clampedDt;
        if (Math.abs(body.vx) <= decel) {
          body.vx = 0;
        } else {
          body.vx -= Math.sign(body.vx) * decel;
        }
      } else if (input.left && !input.right) {
        body.facing = -1;
        const step = (body.vx > 0 ? GROUND_DECEL * 1.4 : GROUND_ACCEL) * clampedDt;
        body.vx = Math.max(-WALK_SPEED, body.vx - step);
      } else if (input.right && !input.left) {
        body.facing = 1;
        const step = (body.vx < 0 ? GROUND_DECEL * 1.4 : GROUND_ACCEL) * clampedDt;
        body.vx = Math.min(WALK_SPEED, body.vx + step);
      } else {
        const decel = GROUND_DECEL * clampedDt;
        if (Math.abs(body.vx) <= decel) {
          body.vx = 0;
        } else {
          body.vx -= Math.sign(body.vx) * decel;
        }
      }
    } else {
      // Gentle air control (authentic Maple inertia)
      if (input.left && !input.right) {
        body.facing = -1;
        body.vx = Math.max(-WALK_SPEED * 1.15, body.vx - 520 * clampedDt);
      } else if (input.right && !input.left) {
        body.facing = 1;
        body.vx = Math.min(WALK_SPEED * 1.15, body.vx + 520 * clampedDt);
      }
    }

    // 4. Jump / Drop-down / Double-jump (Flash Jump!)
    if (input.jumpJustPressed) {
      if (body.onGround) {
        if (input.down) {
          // Check if there is a lower foothold below before dropping through
          const lower = this.findFootholdBelow(body.x, body.y + 8, body.footholdId);
          if (lower) {
            body.onGround = false;
            body.footholdId = null;
            body.dropThroughUntil = nowMs + 190;
            body.y += 4;
            body.vy = 80;
            body.airborneMs = 0;
            body.jumpedAirborne = true;
            res.jumped = true;
          }
        } else {
          body.onGround = false;
          body.footholdId = null;
          body.vy = JUMP_VELOCITY;
          body.airJumpsUsed = 0;
          body.airborneMs = 0;
          body.jumpedAirborne = true;
          res.jumped = true;
        }
      } else if (input.canDoubleJump && body.airJumpsUsed === 0) {
        body.airJumpsUsed = 1;
        body.vx = body.facing * DOUBLE_JUMP_VX;
        body.vy = Math.min(body.vy, 0) + DOUBLE_JUMP_VY;
        if (body.vy < -460) body.vy = -460;
        body.jumpedAirborne = true;
        res.doubleJumped = true;
      }
    }

    // 5. Integrate position
    const prevY = body.y;
    let nextX = body.x + body.vx * clampedDt;
    nextX = Math.max(this.bounds.minX + 20, Math.min(this.bounds.maxX - 20, nextX));

    if (body.onGround && body.footholdId !== null) {
      let currentFh = this.footholdsById.get(body.footholdId);
      if (!currentFh) {
        body.onGround = false;
        body.footholdId = null;
        body.airborneMs = 0;
      } else {
        // Follow foothold chain left or right
        let guard = 0;
        while (currentFh && guard++ < 8) {
          if (nextX < currentFh.x1) {
            const prevFh: Foothold | undefined = currentFh.prev
              ? this.footholdsById.get(currentFh.prev)
              : undefined;
            if (prevFh && Math.abs(prevFh.x2 - prevFh.x1) >= 1) {
              currentFh = prevFh;
              continue;
            }
            // Walked off left edge
            currentFh = undefined;
            break;
          }
          if (nextX > currentFh.x2) {
            const nextFh: Foothold | undefined = currentFh.next
              ? this.footholdsById.get(currentFh.next)
              : undefined;
            if (nextFh && Math.abs(nextFh.x2 - nextFh.x1) >= 1) {
              currentFh = nextFh;
              continue;
            }
            // Walked off right edge
            currentFh = undefined;
            break;
          }
          break;
        }

        body.x = nextX;
        if (currentFh) {
          body.footholdId = currentFh.id;
          body.y = this.getFootholdY(currentFh, nextX);
          body.vy = 0;
          body.airborneMs = 0;
          body.jumpedAirborne = false;
        } else {
          // Try snapping to an adjacent foothold within 10px before falling
          const snap = this.findFootholdBelow(nextX, body.y - 8);
          if (snap && Math.abs(snap.y - body.y) <= 14) {
            body.footholdId = snap.fh.id;
            body.y = snap.y;
            body.vy = 0;
            body.airborneMs = 0;
            body.jumpedAirborne = false;
          } else {
            body.onGround = false;
            body.footholdId = null;
            body.airborneMs = 0;
          }
        }
      }
    } else {
      // Airborne gravity & landing detection
      body.airborneMs = (body.airborneMs ?? 0) + clampedDt * 1000;
      body.vy = Math.min(MAX_FALL_SPEED, body.vy + GRAVITY * clampedDt);
      body.x = nextX;
      const nextY = body.y + body.vy * clampedDt;

      if (body.vy >= 0 && nowMs >= body.dropThroughUntil) {
        let landedFh: Foothold | null = null;
        let landedY = Infinity;
        for (const fh of this.walkable) {
          if (body.x < fh.x1 - 1 || body.x > fh.x2 + 1) continue;
          const fy = this.getFootholdY(fh, body.x);
          if (prevY <= fy + 6 && nextY >= fy - 1 && fy < landedY) {
            landedFh = fh;
            landedY = fy;
          }
        }
        if (landedFh) {
          body.y = landedY;
          body.vy = 0;
          body.onGround = true;
          body.footholdId = landedFh.id;
          body.airJumpsUsed = 0;
          body.airborneMs = 0;
          body.jumpedAirborne = false;
          res.landed = true;
        } else {
          body.y = nextY;
        }
      } else {
        body.y = nextY;
      }

      // Safety floor so player can never fall into void
      if (body.y > this.bounds.maxY + 260) {
        const rescue = this.findFootholdBelow(body.x, this.bounds.minY - 100);
        if (rescue) {
          body.y = rescue.y;
          body.footholdId = rescue.fh.id;
          body.onGround = true;
          body.vy = 0;
          body.airborneMs = 0;
          body.jumpedAirborne = false;
        } else {
          body.y = this.bounds.maxY;
          body.vy = 0;
          body.onGround = true;
          body.airborneMs = 0;
          body.jumpedAirborne = false;
        }
      }
    }

    return res;
  }

  private findNearbyLadder(x: number, y: number, goingDown: boolean): LadderRope | null {
    for (const lr of this.ladders) {
      if (Math.abs(x - lr.x) > 18) continue;
      if (goingDown) {
        if (y >= lr.y1 - 16 && y <= lr.y2 - 8) return lr;
      } else {
        if (y >= lr.y1 + 6 && y <= lr.y2 + 60) return lr;
      }
    }
    return null;
  }
}
