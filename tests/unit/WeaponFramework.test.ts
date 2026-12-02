import { describe, expect, it } from 'vitest';
import {
  attackSpeedToScale,
  canShowShield,
  getStrikeFrameIndex,
  isAttackPose,
  resolveWeaponProfile,
} from '../../src/engine/WeaponFramework';
import type { ItemMetaData, SkinData } from '../../src/types/assets';

function makeSkin(poses: string[]): SkinData {
  const body: SkinData['body'] = {};
  for (const pose of poses) {
    body[pose] = [{ delay: 120 }, { delay: 120 }, { delay: 120 }];
  }
  return { id: 2000, body, head: {} };
}

function makeWeapon(overrides: Partial<ItemMetaData>): ItemMetaData {
  return {
    id: 1302000,
    frames: {
      stand1: [{ delay: 100 }],
      walk1: [{ delay: 100 }],
      swingO1: [{ delay: 100 }, { delay: 100 }, { delay: 100 }],
    },
    ...overrides,
  };
}

describe('WeaponFramework', () => {
  it('resolves unarmed fallback cleanly when weaponMeta is null', () => {
    const profile = resolveWeaponProfile(null, makeSkin(['stand1', 'walk1', 'swingO1', 'swingO2']));
    expect(profile.archetype).toBe('unarmed');
    expect(profile.standPose).toBe('stand1');
    expect(profile.walkPose).toBe('walk1');
    expect(profile.attackPoses).toEqual(['swingO1', 'swingO2']);
    expect(profile.projectile).toBeNull();
    expect(canShowShield(profile)).toBe(true);
  });

  it('infers archetypes from weaponType, subCategory, and frame structure fallbacks', () => {
    const skin = makeSkin([
      'stand1',
      'stand2',
      'walk1',
      'walk2',
      'swingO1',
      'swingT1',
      'swingP1',
      'shoot1',
      'shoot2',
    ]);

    const claw = resolveWeaponProfile(
      makeWeapon({
        id: 1472000,
        frames: { stand1: [{}], walk1: [{}], swingO1: [{}, {}, {}] },
      }),
      skin,
    );
    expect(claw.archetype).toBe('claw');
    expect(claw.projectile).toBe('shuriken');
    expect(claw.afterImageType).toBeNull();
    expect(canShowShield(claw)).toBe(false);

    const cashCrossbow = resolveWeaponProfile(
      makeWeapon({
        id: 1702999,
        frames: { stand2: [{}], walk2: [{}], shoot2: [{}, {}, {}, {}, {}] },
      }),
      skin,
    );
    expect(cashCrossbow.archetype).toBe('crossbow');
    expect(cashCrossbow.projectile).toBe('bolt');
    expect(cashCrossbow.standPose).toBe('stand2');
    expect(cashCrossbow.walkPose).toBe('walk2');

    const subCatPolearm = resolveWeaponProfile(
      makeWeapon({
        id: 1702888,
        subCategory: 'Pole Arm',
        frames: { stand2: [{}], walk2: [{}], swingP1: [{}, {}, {}] },
      }),
      skin,
    );
    expect(subCatPolearm.archetype).toBe('polearm_spear');
  });

  it('falls back from stand2/walk2 to stand1/walk1 when skin or item lacks pose 2', () => {
    const skinOnlyPose1 = makeSkin(['stand1', 'walk1', 'swingT1']);
    const twoHanded = resolveWeaponProfile(
      makeWeapon({
        id: 1402000,
        stand: 2,
        walk: 2,
        frames: { stand1: [{}], walk1: [{}], swingT1: [{}, {}, {}] },
      }),
      skinOnlyPose1,
    );
    expect(twoHanded.archetype).toBe('two_handed_melee');
    expect(twoHanded.standPose).toBe('stand1');
    expect(twoHanded.walkPose).toBe('walk1');
    expect(canShowShield(twoHanded)).toBe(false);
  });

  it('computes strike frame indices, speed scales, and attack pose predicates', () => {
    expect(getStrikeFrameIndex('swingO1', 3)).toBe(2);
    expect(getStrikeFrameIndex('stabO1', 2)).toBe(1);
    expect(getStrikeFrameIndex('proneStab', 2)).toBe(1);
    expect(getStrikeFrameIndex('shoot2', 5)).toBe(2);
    expect(getStrikeFrameIndex('swingO1', 1)).toBe(0);

    expect(attackSpeedToScale(2)).toBe(0.5);
    expect(attackSpeedToScale(6)).toBe(0.75);
    expect(attackSpeedToScale(9)).toBe(0.92);

    expect(isAttackPose('swingO1')).toBe(true);
    expect(isAttackPose('proneStab')).toBe(true);
    expect(isAttackPose('stand1')).toBe(false);
  });
});
