import type { ItemMetaData, SkinData } from '../types/assets';
import type { AttackPose, CharacterPose } from '../types/game';

export type WeaponArchetypeId =
  | 'one_handed_melee'
  | 'magic_staff'
  | 'two_handed_melee'
  | 'polearm_spear'
  | 'bow'
  | 'crossbow'
  | 'claw'
  | 'unarmed';

export type BasicProjectileKind = 'arrow' | 'bolt' | 'shuriken' | null;

export interface WeaponHitboxSpec {
  offsetX: number;
  offsetY: number;
  halfW: number;
  halfH: number;
}

export interface WeaponArchetypeSpec {
  id: WeaponArchetypeId;
  standPose: 'stand1' | 'stand2';
  walkPose: 'walk1' | 'walk2';
  attackPoses: AttackPose[];
  defaultAfterImage: string | null;
  defaultSfx: string;
  defaultAttackSpeed: number;
  projectile: BasicProjectileKind;
  hitbox: WeaponHitboxSpec;
}

export interface ResolvedWeaponProfile {
  archetype: WeaponArchetypeId;
  weaponType: number | null;
  standPose: 'stand1' | 'stand2';
  walkPose: 'walk1' | 'walk2';
  attackPoses: AttackPose[];
  afterImageType: string | null;
  sfxKey: string;
  attackSpeed: number;
  speedScale: number;
  projectile: BasicProjectileKind;
  hitbox: WeaponHitboxSpec;
}

export const ALL_ATTACK_POSES: readonly AttackPose[] = [
  'swingO1',
  'swingO2',
  'swingO3',
  'stabO1',
  'swingT1',
  'swingT2',
  'swingT3',
  'swingP1',
  'stabT1',
  'shoot1',
  'shoot2',
  'proneStab',
];

const STANDING_ATTACK_POSES: readonly AttackPose[] = [
  'swingO1',
  'swingO2',
  'swingO3',
  'stabO1',
  'swingT1',
  'swingT2',
  'swingT3',
  'swingP1',
  'stabT1',
  'shoot1',
  'shoot2',
];

const ATTACK_POSE_SET = new Set<string>(ALL_ATTACK_POSES);

export function isAttackPose(pose: CharacterPose | string): pose is AttackPose {
  return ATTACK_POSE_SET.has(pose);
}

/**
 * Shared MapleStory GMS v83 weapon category frameworks.
 * Weapons within the same category share identical posture, attack cycle,
 * strike timing, afterimage family, projectile type, and reach — differing only
 * in visual sprites and per-item stats (e.g., attackSpeed / afterImage).
 */
export const WEAPON_ARCHETYPES: Record<WeaponArchetypeId, WeaponArchetypeSpec> = {
  one_handed_melee: {
    id: 'one_handed_melee',
    standPose: 'stand1',
    walkPose: 'walk1',
    attackPoses: ['swingO1', 'swingO2', 'swingO3', 'stabO1'],
    defaultAfterImage: 'swordOL',
    defaultSfx: 'swordL',
    defaultAttackSpeed: 5,
    projectile: null,
    hitbox: { offsetX: 54, offsetY: -24, halfW: 54, halfH: 38 },
  },
  magic_staff: {
    id: 'magic_staff',
    standPose: 'stand1',
    walkPose: 'walk1',
    attackPoses: ['swingO1', 'swingO2', 'swingO3', 'stabO1'],
    defaultAfterImage: 'mace',
    defaultSfx: 'mace',
    defaultAttackSpeed: 6,
    projectile: null,
    hitbox: { offsetX: 56, offsetY: -24, halfW: 56, halfH: 38 },
  },
  two_handed_melee: {
    id: 'two_handed_melee',
    standPose: 'stand2',
    walkPose: 'walk2',
    attackPoses: ['swingT1', 'swingT2', 'swingT3', 'stabO1'],
    defaultAfterImage: 'swordTS',
    defaultSfx: 'swordL',
    defaultAttackSpeed: 6,
    projectile: null,
    hitbox: { offsetX: 62, offsetY: -26, halfW: 64, halfH: 42 },
  },
  polearm_spear: {
    id: 'polearm_spear',
    standPose: 'stand2',
    walkPose: 'walk2',
    attackPoses: ['swingP1', 'stabT1', 'swingT2'],
    defaultAfterImage: 'poleArm',
    defaultSfx: 'swordL',
    defaultAttackSpeed: 6,
    projectile: null,
    hitbox: { offsetX: 72, offsetY: -26, halfW: 72, halfH: 42 },
  },
  bow: {
    id: 'bow',
    standPose: 'stand1',
    walkPose: 'walk1',
    attackPoses: ['shoot1'],
    defaultAfterImage: 'bow',
    defaultSfx: 'bow',
    defaultAttackSpeed: 5,
    projectile: 'arrow',
    hitbox: { offsetX: 130, offsetY: -26, halfW: 118, halfH: 38 },
  },
  crossbow: {
    id: 'crossbow',
    standPose: 'stand2',
    walkPose: 'walk2',
    attackPoses: ['shoot2'],
    defaultAfterImage: 'crossBow',
    defaultSfx: 'bow',
    defaultAttackSpeed: 6,
    projectile: 'bolt',
    hitbox: { offsetX: 130, offsetY: -26, halfW: 118, halfH: 38 },
  },
  claw: {
    id: 'claw',
    standPose: 'stand1',
    walkPose: 'walk1',
    attackPoses: ['swingO1', 'swingO2', 'swingO3'],
    defaultAfterImage: null,
    defaultSfx: 'tGlove',
    defaultAttackSpeed: 4,
    projectile: 'shuriken',
    hitbox: { offsetX: 122, offsetY: -26, halfW: 110, halfH: 38 },
  },
  unarmed: {
    id: 'unarmed',
    standPose: 'stand1',
    walkPose: 'walk1',
    attackPoses: ['swingO1', 'swingO2', 'swingO3', 'stabO1'],
    defaultAfterImage: 'barehands',
    defaultSfx: 'barehands',
    defaultAttackSpeed: 5,
    projectile: null,
    hitbox: { offsetX: 46, offsetY: -22, halfW: 44, halfH: 34 },
  },
};

/**
 * Maps canonical GMS v83 weapon type codes (Math.floor((id - 1000000) / 10000)
 * or Cash weapon perWeaponType keys) to their shared archetype.
 */
const WEAPON_TYPE_TO_ARCHETYPE: Record<number, WeaponArchetypeId> = {
  30: 'one_handed_melee', // One-Handed Sword
  31: 'one_handed_melee', // One-Handed Axe
  32: 'one_handed_melee', // One-Handed Blunt
  33: 'one_handed_melee', // Dagger
  37: 'magic_staff', // Wand
  38: 'magic_staff', // Staff
  40: 'two_handed_melee', // Two-Handed Sword
  41: 'two_handed_melee', // Two-Handed Axe
  42: 'two_handed_melee', // Two-Handed Blunt
  43: 'polearm_spear', // Spear
  44: 'polearm_spear', // Polearm
  45: 'bow', // Bow
  46: 'crossbow', // Crossbow
  47: 'claw', // Claw
  48: 'one_handed_melee', // Knuckle
  49: 'bow', // Gun
};

function hasItemAction(meta: ItemMetaData | null | undefined, action: string): boolean {
  if (!meta) return false;
  return Boolean(meta.frames?.[action]?.length || meta.frameBooks?.[action]?.frames?.length);
}

function hasSkinAction(skin: SkinData | null | undefined, action: string): boolean {
  if (!skin) return true;
  return Boolean(skin.body?.[action]?.length);
}

function inferWeaponType(meta: ItemMetaData): number | null {
  if (typeof meta.weaponType === 'number' && Number.isFinite(meta.weaponType)) {
    return meta.weaponType;
  }
  if (meta.id >= 1300000 && meta.id < 1700000) {
    return Math.floor((meta.id - 1000000) / 10000);
  }
  return null;
}

function inferArchetype(meta: ItemMetaData, weaponType: number | null): WeaponArchetypeId {
  if (weaponType !== null && WEAPON_TYPE_TO_ARCHETYPE[weaponType]) {
    return WEAPON_TYPE_TO_ARCHETYPE[weaponType];
  }
  const sub = (meta.subCategory || '').toLowerCase();
  if (sub.includes('bow') && !sub.includes('cross')) return 'bow';
  if (sub.includes('crossbow')) return 'crossbow';
  if (sub.includes('claw')) return 'claw';
  if (sub.includes('wand') || sub.includes('staff')) return 'magic_staff';
  if (sub.includes('spear') || sub.includes('pole')) return 'polearm_spear';
  if (sub.includes('two-handed')) return 'two_handed_melee';
  if (sub.includes('one-handed') || sub.includes('dagger')) return 'one_handed_melee';

  // Fallback inspection of actual frames for Cash / custom weapons
  if (hasItemAction(meta, 'shoot2')) return 'crossbow';
  if (hasItemAction(meta, 'shoot1') && !hasItemAction(meta, 'swingO1')) return 'bow';
  if (hasItemAction(meta, 'swingP1')) return 'polearm_spear';
  if (hasItemAction(meta, 'swingT1') && !hasItemAction(meta, 'swingO1')) return 'two_handed_melee';
  return 'one_handed_melee';
}

export function canShowShield(profile: ResolvedWeaponProfile): boolean {
  return (
    profile.archetype === 'one_handed_melee' ||
    profile.archetype === 'magic_staff' ||
    profile.archetype === 'unarmed'
  );
}

/**
 * Converts MapleStory attackSpeed (2=Faster .. 9=Slower, 6=Normal) into a snappy
 * delay multiplier so every attack plays 100% of its frames at authentic 079 rhythm
 * (~450ms–700ms instead of raw unscaled 800ms or truncated 340ms).
 */
export function attackSpeedToScale(attackSpeed: number): number {
  const clamped = Math.max(2, Math.min(9, Math.round(attackSpeed)));
  return Math.max(0.5, Math.min(0.92, (6 + clamped) / 16));
}

/**
 * Returns the 0-based body frame index at which the weapon's strike ("出招") lands.
 * In GMS v83, 3-frame swings/shoots strike on frame 2, 2-frame stabs strike on frame 1,
 * and 5-frame crossbow shoot2 fires on frame 2.
 */
export function getStrikeFrameIndex(pose: AttackPose, frameCount: number): number {
  if (frameCount <= 1) return 0;
  if (pose === 'stabO1' || pose === 'proneStab') return Math.min(1, frameCount - 1);
  if (pose === 'shoot2') return Math.min(2, frameCount - 1);
  return frameCount - 1;
}

export function resolveWeaponProfile(
  weaponMeta: ItemMetaData | null | undefined,
  skinData?: SkinData | null,
): ResolvedWeaponProfile {
  if (!weaponMeta) {
    const spec = WEAPON_ARCHETYPES.unarmed;
    const attackPoses = spec.attackPoses.filter((p) => hasSkinAction(skinData, p));
    return {
      archetype: spec.id,
      weaponType: null,
      standPose: spec.standPose,
      walkPose: spec.walkPose,
      attackPoses: attackPoses.length > 0 ? attackPoses : ['swingO1'],
      afterImageType: spec.defaultAfterImage,
      sfxKey: `weapon_${spec.defaultSfx}`,
      attackSpeed: spec.defaultAttackSpeed,
      speedScale: attackSpeedToScale(spec.defaultAttackSpeed),
      projectile: spec.projectile,
      hitbox: spec.hitbox,
    };
  }

  const weaponType = inferWeaponType(weaponMeta);
  const archetypeId = inferArchetype(weaponMeta, weaponType);
  const spec = WEAPON_ARCHETYPES[archetypeId];

  // Resolve stand pose (prefer WZ stand=2 / stand2 frames if supported by both skin & weapon)
  let standPose: 'stand1' | 'stand2' = spec.standPose;
  if (weaponMeta.stand === 2 || (hasItemAction(weaponMeta, 'stand2') && !hasItemAction(weaponMeta, 'stand1'))) {
    standPose = 'stand2';
  } else if (weaponMeta.stand === 1 && hasItemAction(weaponMeta, 'stand1')) {
    standPose = 'stand1';
  }
  if (standPose === 'stand2' && (!hasSkinAction(skinData, 'stand2') || !hasItemAction(weaponMeta, 'stand2'))) {
    standPose = 'stand1';
  }

  // Resolve walk pose (note: some 2H Cash weapons like 1702010 only define walk1)
  let walkPose: 'walk1' | 'walk2' = spec.walkPose;
  if (weaponMeta.walk === 2 || (hasItemAction(weaponMeta, 'walk2') && !hasItemAction(weaponMeta, 'walk1'))) {
    walkPose = 'walk2';
  } else if (weaponMeta.walk === 1 && hasItemAction(weaponMeta, 'walk1')) {
    walkPose = 'walk1';
  }
  if (walkPose === 'walk2' && (!hasSkinAction(skinData, 'walk2') || !hasItemAction(weaponMeta, 'walk2'))) {
    walkPose = 'walk1';
  }

  // Filter archetype attack poses to those actually present in both skin and weapon
  let attackPoses = spec.attackPoses.filter(
    (p) => hasSkinAction(skinData, p) && hasItemAction(weaponMeta, p),
  );
  if (attackPoses.length === 0) {
    // Broad fallback: pick any standing attack pose the weapon + skin both define
    attackPoses = STANDING_ATTACK_POSES.filter(
      (p) => hasSkinAction(skinData, p) && hasItemAction(weaponMeta, p),
    );
  }
  if (attackPoses.length === 0) {
    attackPoses = ['swingO1'];
  }

  const attackSpeed =
    typeof weaponMeta.attackSpeed === 'number' && Number.isFinite(weaponMeta.attackSpeed)
      ? weaponMeta.attackSpeed
      : spec.defaultAttackSpeed;

  // Claws throw stars rather than drawing a sword slash arc
  const afterImageType =
    archetypeId === 'claw' ? null : (weaponMeta.afterImage ?? spec.defaultAfterImage);

  return {
    archetype: archetypeId,
    weaponType,
    standPose,
    walkPose,
    attackPoses,
    afterImageType,
    sfxKey: `weapon_${weaponMeta.sfx || spec.defaultSfx}`,
    attackSpeed,
    speedScale: attackSpeedToScale(attackSpeed),
    projectile: spec.projectile,
    hitbox: spec.hitbox,
  };
}
