import { describe, expect, it } from 'vitest';
import { FIXED_DT_MS, FixedStepController, createEmptyEdgeFlags } from '../../src/engine/FixedStepLoop';
import { resolveWeaponProfile } from '../../src/engine/WeaponFramework';
import { AttackTimeline } from '../../src/engine/sim/AttackTimeline';
import type { ItemMetaData, SkinData } from '../../src/types/assets';

const TEST_SKIN: SkinData = {
  id: 2000,
  body: {
    stand1: [{ delay: 500 }],
    walk1: [{ delay: 180 }],
    swingO1: [{ delay: 300 }, { delay: 150 }, { delay: 350 }],
    swingO2: [{ delay: 300 }, { delay: 150 }, { delay: 350 }],
    stabO1: [{ delay: 250 }, { delay: 350 }],
    shoot2: [{ delay: 120 }, { delay: 120 }, { delay: 150 }, { delay: 120 }, { delay: 250 }],
    proneStab: [{ delay: 200 }, { delay: 300 }],
  },
  head: {},
};

const ONE_HAND_SWORD: ItemMetaData = {
  id: 1302000,
  attackSpeed: 5,
  frames: {
    stand1: [{}],
    walk1: [{}],
    swingO1: [{}, {}, {}],
    swingO2: [{}, {}, {}],
    stabO1: [{}, {}],
  },
};

const CROSSBOW: ItemMetaData = {
  id: 1462000,
  attackSpeed: 6,
  frames: {
    stand2: [{}],
    walk2: [{}],
    shoot2: [{}, {}, {}, {}, {}],
  },
};

function runAttackAtRefreshRate(hz: number, isSkill: boolean) {
  const profile = resolveWeaponProfile(ONE_HAND_SWORD, TEST_SKIN);
  const loop = new FixedStepController();
  const timeline = new AttackTimeline();
  const frameMs = 1000 / hz;

  let strikeSimMs = -1;
  let endSimMs = -1;
  let startTriggered = false;

  // Trigger attack right as sim reaches tick 2 (even tick aligns across 30Hz, 60Hz, and 120Hz)
  for (let i = 0; i < Math.ceil(1500 / frameMs); i++) {
    const nextReady = Math.floor((loop.simTimeMs + loop.accumulatorMs + frameMs) / FIXED_DT_MS + 1e-6) - 1;
    const triggerNow = !startTriggered && nextReady >= 2;
    if (triggerNow) startTriggered = true;

    loop.pushEdges({
      ...createEmptyEdgeFlags(),
      attackJustPressed: triggerNow && !isSkill,
      skillJustPressed: triggerNow && isSkill,
    });

    loop.advance(frameMs, (_dt, dtMs, simTimeMs, edges) => {
      const startEvents =
        edges.attackJustPressed || edges.skillJustPressed
          ? timeline.startAttack({
              profile,
              job: 'thief',
              speedMultiplier: edges.skillJustPressed ? 0.85 : 1,
              isSkill: edges.skillJustPressed,
              resolveFrameDelays: (pose) => (TEST_SKIN.body[pose] ?? []).map((f) => f.delay ?? 200),
            })
          : [];
      const stepEvents = timeline.step(dtMs);

      for (const ev of [...startEvents, ...stepEvents]) {
        if (ev.type === 'strike') strikeSimMs = simTimeMs;
        if (ev.type === 'attackEnd') endSimMs = simTimeMs;
      }
    });

    if (endSimMs >= 0) break;
  }

  return { strikeSimMs, endSimMs };
}

describe('AttackTimeline', () => {
  it('cycles weapon attack poses, emits strike on exact strikeFrame, and supports proneStab & cancel', () => {
    const profile = resolveWeaponProfile(ONE_HAND_SWORD, TEST_SKIN);
    const timeline = new AttackTimeline();

    const ev1 = timeline.startAttack({
      profile,
      job: 'warrior',
      resolveFrameDelays: (p) => (TEST_SKIN.body[p] ?? []).map((f) => f.delay ?? 200),
    });
    expect(ev1.map((e) => e.type)).toEqual(['attackStart']);
    expect(ev1[0].pose).toBe('swingO1');
    expect(timeline.isPlaying()).toBe(true);

    // Step until attack completes
    const seen: string[] = [];
    for (let i = 0; i < 60 && timeline.isPlaying(); i++) {
      for (const ev of timeline.step(FIXED_DT_MS)) {
        seen.push(`${ev.type}:${ev.frameIdx}`);
      }
    }
    expect(seen).toEqual(['strike:2', 'attackEnd:2']);
    expect(timeline.isPlaying()).toBe(false);

    // Next attack advances cycle to swingO2
    const ev2 = timeline.startAttack({
      profile,
      job: 'warrior',
      resolveFrameDelays: (p) => (TEST_SKIN.body[p] ?? []).map((f) => f.delay ?? 200),
    });
    expect(ev2[0].pose).toBe('swingO2');
    timeline.cancel();
    expect(timeline.isPlaying()).toBe(false);

    // Prone stab uses frame 1 strike
    const evProne = timeline.startAttack({
      profile,
      job: 'warrior',
      pose: 'proneStab',
      isProne: true,
      resolveFrameDelays: (p) => (TEST_SKIN.body[p] ?? []).map((f) => f.delay ?? 200),
    });
    expect(evProne[0].pose).toBe('proneStab');
    const proneSeen: string[] = [];
    for (let i = 0; i < 60 && timeline.isPlaying(); i++) {
      for (const ev of timeline.step(FIXED_DT_MS)) {
        proneSeen.push(`${ev.type}:${ev.frameIdx}`);
      }
    }
    expect(proneSeen).toEqual(['strike:1', 'attackEnd:1']);
  });

  it('fires crossbow shoot2 on frame 2 and immediate strike on 1-frame fallback', () => {
    const xbowProfile = resolveWeaponProfile(CROSSBOW, TEST_SKIN);
    const timeline = new AttackTimeline();

    timeline.startAttack({
      profile: xbowProfile,
      job: 'bowman',
      resolveFrameDelays: (p) => (TEST_SKIN.body[p] ?? []).map((f) => f.delay ?? 200),
    });
    const xbowEvents: string[] = [];
    for (let i = 0; i < 80 && timeline.isPlaying(); i++) {
      for (const ev of timeline.step(FIXED_DT_MS)) {
        xbowEvents.push(`${ev.type}:${ev.frameIdx}`);
      }
    }
    expect(xbowEvents).toEqual(['strike:2', 'attackEnd:4']);

    // Single-frame attack strikes immediately on attackStart
    const instantEvents = timeline.startAttack({
      profile: xbowProfile,
      job: 'bowman',
      resolveFrameDelays: () => [180],
    });
    expect(instantEvents.map((e) => e.type)).toEqual(['attackStart', 'strike']);
  });

  it('triggers identical strike and attackEnd simulation timestamps across 30Hz, 60Hz, and 120Hz', () => {
    for (const isSkill of [false, true]) {
      const t60 = runAttackAtRefreshRate(60, isSkill);
      const t30 = runAttackAtRefreshRate(30, isSkill);
      const t120 = runAttackAtRefreshRate(120, isSkill);

      expect(t60.strikeSimMs).toBeGreaterThan(0);
      expect(t60.endSimMs).toBeGreaterThan(t60.strikeSimMs);
      expect(t30.strikeSimMs).toBeCloseTo(t60.strikeSimMs, 6);
      expect(t30.endSimMs).toBeCloseTo(t60.endSimMs, 6);
      expect(t120.strikeSimMs).toBeCloseTo(t60.strikeSimMs, 6);
      expect(t120.endSimMs).toBeCloseTo(t60.endSimMs, 6);
    }
  });
});
