import type { ChairRarity } from './assets';

export type JobId = 'beginner' | 'thief' | 'magician' | 'bowman' | 'warrior';

export type HairColorKey =
  | 'black'
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'blue'
  | 'purple'
  | 'brown';

export type FaceExpression =
  | 'default'
  | 'blink'
  | 'smile'
  | 'cry'
  | 'angry'
  | 'stunned'
  | 'wink'
  | 'cheers'
  | 'chu';

export type AttackPose =
  | 'swingO1'
  | 'swingO2'
  | 'swingO3'
  | 'stabO1'
  | 'swingT1'
  | 'swingT2'
  | 'swingT3'
  | 'swingP1'
  | 'stabT1'
  | 'shoot1'
  | 'shoot2'
  | 'proneStab';

export type CharacterPose =
  | 'stand1'
  | 'stand2'
  | 'walk1'
  | 'walk2'
  | 'jump'
  | 'ladder'
  | 'rope'
  | 'sit'
  | 'prone'
  | AttackPose
  | 'alert';

export interface AvatarEquips {
  cap?: number;
  longcoat?: number;
  coat?: number;
  pants?: number;
  cape?: number;
  shoes?: number;
  glove?: number;
  faceAcc?: number;
  eyeAcc?: number;
  earring?: number;
  weapon?: number;
  shield?: number;
}

export interface AvatarAppearance {
  skinId: number;
  hairId: number;
  hairColor: HairColorKey;
  faceId: number;
  equips: AvatarEquips;
  chairId?: number;
  petId?: number;
}

export interface OutfitPreset {
  id: string;
  name: string;
  savedAt: number;
  appearance: AvatarAppearance;
}

export type ActiveModal = 'none' | 'cashshop' | 'salon' | 'gacha' | 'worldmap' | 'help';

export interface MegaphoneMessage {
  id: string;
  text: string;
  style: 'blue' | 'red' | 'gold';
  createdAt: number;
}

export interface GachaReward {
  kind: 'chair' | 'item' | 'hair' | 'face';
  id: number;
  name: string;
  iconPath?: string;
  rarity: ChairRarity;
  category?: string;
  subCategory?: string;
  isNew: boolean;
}

export const JOB_META: Record<
  JobId,
  { name: string; title: string; skillName: string; movementHint: string; color: string }
> = {
  beginner: {
    name: '新手',
    title: '彩虹岛初心',
    skillName: '蜗牛投掷',
    movementHint: '基础跳跃',
    color: '#9fb4c7',
  },
  thief: {
    name: '飞侠',
    title: '隐士 / 侠盗',
    skillName: '飞镖散射',
    movementHint: '空中二段跳 (草上飞)',
    color: '#9c7aff',
  },
  magician: {
    name: '法师',
    title: '冰雷 / 主教',
    skillName: '冰霜星爆',
    movementHint: 'Q 瞬间移动',
    color: '#4fc3ff',
  },
  bowman: {
    name: '弓手',
    title: '神射手',
    skillName: '暴风箭雨',
    movementHint: '远程连发',
    color: '#5ad67a',
  },
  warrior: {
    name: '战士',
    title: '黑骑士 / 英雄',
    skillName: '龙咆哮',
    movementHint: '震屏冲击波',
    color: '#ff6e54',
  },
};

export const HAIR_COLORS: { key: HairColorKey; label: string; hex: string; offset: number }[] = [
  { key: 'black', label: '玄黑', hex: '#23262e', offset: 0 },
  { key: 'red', label: '绯红', hex: '#d43c44', offset: 1 },
  { key: 'orange', label: '橘橙', hex: '#ea8531', offset: 2 },
  { key: 'yellow', label: '金黄', hex: '#e6c33c', offset: 3 },
  { key: 'green', label: '森绿', hex: '#43a867', offset: 4 },
  { key: 'blue', label: '海蓝', hex: '#3d7ee6', offset: 5 },
  { key: 'purple', label: '暮紫', hex: '#8e55d9', offset: 6 },
  { key: 'brown', label: '栗棕', hex: '#8a5b3c', offset: 7 },
];

export const EXPRESSION_SLOTS: { key: FaceExpression; label: string; fnKey: string; numKey: string }[] = [
  { key: 'smile', label: '笑脸', fnKey: 'F1', numKey: '1' },
  { key: 'cry', label: '哭泣', fnKey: 'F2', numKey: '2' },
  { key: 'angry', label: '生气', fnKey: 'F3', numKey: '3' },
  { key: 'stunned', label: '晕眩', fnKey: 'F4', numKey: '4' },
  { key: 'wink', label: '眨眼', fnKey: 'F5', numKey: '5' },
  { key: 'cheers', label: '开心', fnKey: 'F6', numKey: '6' },
  { key: 'chu', label: '亲亲', fnKey: 'F7', numKey: '7' },
];
