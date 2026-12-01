/**
 * Asset schemas strictly aligned with docs/ASSET_FETCH_PLAN.md.
 * Designed with graceful tolerance for minor optional field variations
 * when the offline asset bundle is merged in.
 */

export interface Vec2 {
  x: number;
  y: number;
}

export type ItemCategory =
  | 'hair'
  | 'face'
  | 'cap'
  | 'longcoat'
  | 'coat'
  | 'pants'
  | 'cape'
  | 'shoes'
  | 'glove'
  | 'accessory'
  | 'weapon';

export type ChairRarity = 'common' | 'rare' | 'epic' | 'legendary';

export interface ManifestMapEntry {
  id: number;
  key: string;
  name: string;
  zhName: string;
  dataPath: string;
  imagePath: string;
  minimapPath?: string;
  bgmPath?: string;
}

export interface ManifestSkinEntry {
  id: number;
  name: string;
  zhName: string;
  dataPath: string;
}

export interface ManifestItemEntry {
  id: number;
  name: string;
  zhName?: string;
  gender?: 'male' | 'female' | 'unisex';
  subCategory?: string;
  isCash?: boolean;
  iconPath?: string;
  metaPath: string;
}

export interface ManifestChairEntry {
  id: number;
  name: string;
  zhName?: string;
  rarity?: ChairRarity;
  iconPath?: string;
  metaPath: string;
}

export interface ManifestMobEntry {
  id: number;
  name: string;
  zhName?: string;
  metaPath: string;
}

export interface ManifestNpcEntry {
  id: number;
  name: string;
  zhName?: string;
  metaPath: string;
}

export interface AssetManifest {
  version: string;
  generatedAt?: string;
  zmap?: string;
  maps: ManifestMapEntry[];
  audio?: {
    bgm?: Record<string, string>;
    sfx?: Record<string, string>;
  };
  skins: ManifestSkinEntry[];
  items: Partial<Record<ItemCategory, ManifestItemEntry[]>>;
  chairs: ManifestChairEntry[];
  mobs?: ManifestMobEntry[];
  npcs?: ManifestNpcEntry[];
}

/* ---------- Map Data ---------- */

export interface Foothold {
  id: number;
  next: number;
  prev: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  layerId?: number;
  groupId?: number;
}

export interface LadderRope {
  x: number;
  y1: number;
  y2: number;
  isLadder?: boolean;
}

export interface MapPortal {
  portalName: string;
  toName: string;
  type: number;
  toMap: number;
  x: number;
  y: number;
}

export interface MapNpcPlacement {
  id: number;
  name?: string;
  x: number;
  y: number;
  flip?: boolean;
  hidden?: boolean;
  footholdId?: number;
}

export interface MapMiniMapMeta {
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  magnification?: number;
}

export interface MapBackgroundLayer {
  idx: number;
  bS: string;
  no: number;
  ani?: number;
  file: string;
  origin: Vec2;
  width: number;
  height: number;
  x: number;
  y: number;
  rx: number;
  ry: number;
  cx: number;
  cy: number;
  type: number;
  f: number;
  a: number;
  front: number;
}

export interface MapData {
  id: number;
  name: string;
  zhName?: string;
  backgroundMusic?: string;
  bounds?: {
    originX?: number;
    originY?: number;
    width?: number;
    height?: number;
    minX?: number;
    minY?: number;
    maxX?: number;
    maxY?: number;
  };
  miniMapMeta?: MapMiniMapMeta;
  miniMap?: MapMiniMapMeta;
  backgrounds?: MapBackgroundLayer[];
  footholds: Record<string, Foothold> | Foothold[];
  ladderRopes?: LadderRope[];
  portals?: MapPortal[];
  npcs?: MapNpcPlacement[];
}

/* ---------- Paper Doll Skin & Items ---------- */

export interface SpritePartFrame {
  file?: string;
  image?: string; // fallback if base64
  origin?: Vec2;
  originOrZero?: Vec2;
  map?: Record<string, Vec2>;
  mapOffset?: Record<string, Vec2>;
  z?: string;
  position?: string;
}

export interface ActionFrame {
  delay?: number;
  parts?: Record<string, SpritePartFrame>;
  effects?: Record<string, SpritePartFrame>;
}

export interface SkinData {
  id: number;
  name?: string;
  zhName?: string;
  body: Record<string, ActionFrame[]>;
  head: Record<string, ActionFrame | ActionFrame[] | Record<string, SpritePartFrame>>;
}

export interface ItemMetaData {
  id: number;
  name?: string;
  zhName?: string;
  category?: ItemCategory;
  subCategory?: string;
  isCash?: boolean;
  vslots?: string;
  islots?: string;
  icon?: string;
  frames?: Record<string, ActionFrame[]>;
  frameBooks?: Record<string, { frames: ActionFrame[] }>;
}

/* ---------- Chair / Mob / NPC ---------- */

export interface ChairFrame {
  file: string;
  origin?: Vec2;
  delay?: number;
}

export interface ChairMetaData {
  id: number;
  name?: string;
  zhName?: string;
  description?: string;
  bodyRelMove?: Vec2;
  z?: number | string;
  frames: ChairFrame[];
}

export interface MobMetaData {
  id: number;
  name?: string;
  zhName?: string;
  hp?: number;
  animations?: Partial<Record<'stand' | 'move' | 'hit1' | 'die1', string>>;
}

export interface NpcMetaData {
  id: number;
  name?: string;
  zhName?: string;
  stand?: string;
}
