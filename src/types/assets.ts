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
  | 'weapon'
  | 'shield';

export type ChairRarity = 'common' | 'rare' | 'epic' | 'legendary';

export interface MapTileEntry {
  col: number;
  row: number;
  x: number;
  y: number;
  w: number;
  h: number;
  file: string;
}

export interface MapTilesMeta {
  tileSize: number;
  width: number;
  height: number;
  cols: number;
  rows: number;
  tiles: MapTileEntry[];
}

export interface ManifestMapEntry {
  id: number;
  key: string;
  name: string;
  zhName: string;
  dataPath: string;
  imagePath: string;
  tilesPath?: string;
  minimapPath?: string;
  bgmPath?: string;
  isWild?: boolean;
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

export interface ManifestPetEntry {
  id: number;
  name: string;
  zhName?: string;
  iconPath?: string;
  metaPath: string;
}

export interface AssetManifest {
  version: string;
  generatedAt?: string;
  zmap?: string;
  afterimages?: string;
  effects?: string;
  portal?: string;
  combatItems?: string;
  skills?: string;
  ui?: string;
  worldMaps?: string;
  maps: ManifestMapEntry[];
  audio?: {
    bgm?: Record<string, string>;
    sfx?: Record<string, string>;
  };
  skins: ManifestSkinEntry[];
  items: Partial<Record<ItemCategory, ManifestItemEntry[]>>;
  chairs: ManifestChairEntry[];
  pets?: ManifestPetEntry[];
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

export interface AfterimageFrame {
  file: string;
  origin: Vec2;
  delay: number;
  a0?: number;
  a1?: number;
}

export interface AfterimageAction {
  strikeFrame: number;
  lt?: Vec2;
  rb?: Vec2;
  frames: AfterimageFrame[];
}

export interface AfterimageAtlas {
  version?: string;
  types: Record<string, Record<string, AfterimageAction>>;
}

export interface EffectSpriteFrame {
  file: string;
  origin: Vec2;
  width?: number;
  height?: number;
  delay?: number;
}

export interface BasicEffectsAtlas {
  version?: string;
  digits: {
    noRed0: EffectSpriteFrame[];
    noRed1: EffectSpriteFrame[];
    noCri0: EffectSpriteFrame[];
    noCri1: EffectSpriteFrame[];
  };
  critBadge?: EffectSpriteFrame;
  hitSparks?: Record<string, EffectSpriteFrame[]>;
}

export interface PortalAnimAtlas {
  version?: string;
  frames: EffectSpriteFrame[];
}

export interface CombatDropEntry extends EffectSpriteFrame {
  name?: string;
}

export interface CombatItemsAtlas {
  version?: string;
  mesos: EffectSpriteFrame[][];
  drops: Record<string, CombatDropEntry>;
  projectiles: Record<string, EffectSpriteFrame[]>;
}

export interface SkillEffectsAtlas {
  version?: string;
  animations: Record<string, EffectSpriteFrame[]>;
}

export interface UiAtlas {
  version?: string;
  cursors: {
    idle: EffectSpriteFrame;
    hover: EffectSpriteFrame;
    active: EffectSpriteFrame;
  };
  chatBalloon: Record<
    'nw' | 'n' | 'ne' | 'w' | 'c' | 'e' | 'sw' | 's' | 'se' | 'arrow',
    EffectSpriteFrame
  >;
  nameTag: Record<'w' | 'c' | 'e', EffectSpriteFrame>;
}

export interface WorldMapSpot {
  mapId: number;
  zhName: string;
  type: 'town' | 'field';
  x: number;
  y: number;
}

export interface WorldMapRegion {
  key: string;
  zhName: string;
  imagePath: string;
  width: number;
  height: number;
  spots: WorldMapSpot[];
}

export interface WorldMapAtlas {
  version?: string;
  regions: WorldMapRegion[];
}

export interface PetMetaData {
  id: number;
  name?: string;
  zhName?: string;
  iconPath?: string;
  actions: Partial<Record<'stand0' | 'move' | 'jump' | 'hang', EffectSpriteFrame[]>>;
}

export interface ItemMetaData {
  id: number;
  name?: string;
  zhName?: string;
  category?: ItemCategory;
  subCategory?: string;
  isCash?: boolean;
  vslots?: string | string[];
  islots?: string | string[];
  weaponType?: number;
  stand?: 1 | 2;
  walk?: 1 | 2;
  attackSpeed?: number;
  afterImage?: string;
  sfx?: string;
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
