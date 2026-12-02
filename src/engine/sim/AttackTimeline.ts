import type { AttackPose, JobId } from '../../types/game';
import { getStrikeFrameIndex, type ResolvedWeaponProfile } from '../WeaponFramework';

export interface AttackTimelineEvent {
  type: 'attackStart' | 'strike' | 'attackEnd';
  pose: AttackPose;
  frameIdx: number;
  profile: ResolvedWeaponProfile;
  speedScale: number;
  isSkill: boolean;
  isProne: boolean;
  job: JobId;
}

export interface StartAttackParams {
  profile: ResolvedWeaponProfile;
  job: JobId;
  pose?: AttackPose;
  resolveFrameDelays: (pose: AttackPose) => number[];
  speedMultiplier?: number;
  isSkill?: boolean;
  isProne?: boolean;
  force?: boolean;
}

interface ActiveTimelineState {
  pose: AttackPose;
  frameDelays: number[];
  speedScale: number;
  strikeFrame: number;
  strikeFired: boolean;
  frameIdx: number;
  elapsedMs: number;
  profile: ResolvedWeaponProfile;
  isSkill: boolean;
  isProne: boolean;
  job: JobId;
}

/**
 * Pure TypeScript, Pixi-free attack frame & strike timeline driven by the
 * 60Hz fixed simulation loop. Reads frame delays directly from SkinData so
 * animation data remains the single source of truth.
 */
export class AttackTimeline {
  private cycleIdx = 0;
  private active: ActiveTimelineState | null = null;

  isPlaying(): boolean {
    return this.active !== null;
  }

  getActivePose(): AttackPose | null {
    return this.active?.pose ?? null;
  }

  getFrameIdx(): number {
    return this.active?.frameIdx ?? 0;
  }

  getSpeedScale(): number {
    return this.active?.speedScale ?? 1;
  }

  resetCycle(): void {
    this.cycleIdx = 0;
  }

  cancel(): void {
    this.active = null;
  }

  startAttack(params: StartAttackParams): AttackTimelineEvent[] {
    if (this.active && !params.force) {
      return [];
    }

    const poses = params.profile.attackPoses;
    let chosenPose: AttackPose;
    if (params.isProne || params.pose === 'proneStab') {
      chosenPose = 'proneStab';
    } else if (params.pose && poses.includes(params.pose)) {
      chosenPose = params.pose;
    } else {
      chosenPose = poses[this.cycleIdx % Math.max(1, poses.length)] ?? 'swingO1';
      this.cycleIdx = (this.cycleIdx + 1) % Math.max(1, poses.length);
    }

    const rawDelays = params.resolveFrameDelays(chosenPose);
    const frameDelays = rawDelays.length > 0 ? rawDelays : [200];
    const strikeFrame = getStrikeFrameIndex(chosenPose, frameDelays.length);
    const speedScale = params.profile.speedScale * (params.speedMultiplier ?? 1);

    this.active = {
      pose: chosenPose,
      frameDelays,
      speedScale,
      strikeFrame,
      strikeFired: false,
      frameIdx: 0,
      elapsedMs: 0,
      profile: params.profile,
      isSkill: Boolean(params.isSkill),
      isProne: Boolean(params.isProne),
      job: params.job,
    };

    const events: AttackTimelineEvent[] = [
      {
        type: 'attackStart',
        pose: chosenPose,
        frameIdx: 0,
        profile: params.profile,
        speedScale,
        isSkill: Boolean(params.isSkill),
        isProne: Boolean(params.isProne),
        job: params.job,
      },
    ];

    if (strikeFrame === 0) {
      this.active.strikeFired = true;
      events.push({
        type: 'strike',
        pose: chosenPose,
        frameIdx: 0,
        profile: params.profile,
        speedScale,
        isSkill: Boolean(params.isSkill),
        isProne: Boolean(params.isProne),
        job: params.job,
      });
    }

    return events;
  }

  step(dtMs: number): AttackTimelineEvent[] {
    const cur = this.active;
    if (!cur || dtMs <= 0) return [];

    const events: AttackTimelineEvent[] = [];
    const clampedIdx = Math.min(cur.frameIdx, cur.frameDelays.length - 1);
    const rawDelay = Math.max(60, Math.abs(cur.frameDelays[clampedIdx] ?? 200));
    const scaledDelay = Math.max(45, Math.round(rawDelay * cur.speedScale));
    cur.elapsedMs += dtMs;

    if (cur.elapsedMs >= scaledDelay) {
      cur.elapsedMs -= scaledDelay;
      if (cur.frameIdx + 1 < cur.frameDelays.length) {
        cur.frameIdx++;
        if (!cur.strikeFired && cur.frameIdx >= cur.strikeFrame) {
          cur.strikeFired = true;
          events.push({
            type: 'strike',
            pose: cur.pose,
            frameIdx: cur.frameIdx,
            profile: cur.profile,
            speedScale: cur.speedScale,
            isSkill: cur.isSkill,
            isProne: cur.isProne,
            job: cur.job,
          });
        }
      } else {
        if (!cur.strikeFired) {
          cur.strikeFired = true;
          events.push({
            type: 'strike',
            pose: cur.pose,
            frameIdx: cur.frameIdx,
            profile: cur.profile,
            speedScale: cur.speedScale,
            isSkill: cur.isSkill,
            isProne: cur.isProne,
            job: cur.job,
          });
        }
        this.active = null;
        events.push({
          type: 'attackEnd',
          pose: cur.pose,
          frameIdx: cur.frameIdx,
          profile: cur.profile,
          speedScale: cur.speedScale,
          isSkill: cur.isSkill,
          isProne: cur.isProne,
          job: cur.job,
        });
      }
    }

    return events;
  }
}
