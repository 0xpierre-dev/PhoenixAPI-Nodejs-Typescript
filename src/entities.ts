/**
 * Data models returned by the PhoenixBot API.
 *
 * Field names are kept exactly as the bot sends them (snake_case), so objects are
 * returned as-is without any copying or renaming. Enumerations are plain `as const`
 * objects (no TypeScript `enum`), each paired with a type of the same name.
 */

type ValueOf<T> = T[keyof T];

export interface Position {
  x: number;
  y: number;
}

export const Direction = {
  Up: 0,
  Right: 1,
  Down: 2,
  Left: 3,
  UpLeft: 4,
  UpRight: 5,
  DownRight: 6,
  DownLeft: 7,
} as const;
export type Direction = ValueOf<typeof Direction>;

export const EntityType = {
  Player: 1,
  Monster: 2,
  Npc: 3,
  Item: 4,
} as const;
export type EntityType = ValueOf<typeof EntityType>;

/** Fields shared by players, monsters and NPCs. */
export interface LivingEntity {
  id: number;
  position: Position;
  direction: Direction;
  animation_status: number;
  speed: number;
  is_in_combat: boolean;
  health_percent: number;
  mana_percent: number;
  level: number;
  champion_level: number;
  current_map_id: number;
}

export interface Player extends LivingEntity {
  entity_type: typeof EntityType.Player;
  sp: number;
  name: string;
  title: string;
  family: string;
  is_gm: boolean;
  reputation_rank: number;
}

export interface Monster extends LivingEntity {
  entity_type: typeof EntityType.Monster;
  vnum: number;
  name: string;
  race: number;
  skin_id: number;
  is_boss: boolean;
}

export interface Npc extends LivingEntity {
  entity_type: typeof EntityType.Npc;
  vnum: number;
  name: string;
  race: number;
  skin_id: number;
  is_boss: boolean;
  owner_id: number;
  is_partner: boolean;
}

/** An item lying on the ground. */
export interface Item {
  entity_type: typeof EntityType.Item;
  id: number;
  position: Position;
  vnum: number;
  quantity: number;
  owner_id: number;
  is_quest_item: boolean;
  name: string;
}

export type Entity = Player | Monster | Npc | Item;

/**
 * Anything that can be targeted. Every entity returned by the API matches this
 * shape, so you can pass a `Monster`, `Player`, `Npc` or `Item` directly.
 */
export interface Target {
  readonly entity_type: EntityType;
  readonly id: number;
}

/** Map cell values returned by `scene.getMapGrid()`. */
export const Cell = {
  Walkable: 0,
  Obstacle: 1,
  Obstacle2: 2,
} as const;
export type Cell = ValueOf<typeof Cell>;

export interface MapGrid {
  width: number;
  height: number;
  grid: Cell[][];
}

export interface PlayerObjManager {
  position: Position;
  dest_position: Position;
  state: number;
  player: Player;
  id: number;
  is_resting: boolean;
}

export const PetState = {
  /** Defensive */
  D: 0,
  /** Stay */
  S: 5,
  /** Follow */
  F: 7,
  WalkAfterF: 8,
  /** Attack */
  A: 12,
  AfterAClick: 15,
  SAfterAOrF: 17,
} as const;
export type PetState = ValueOf<typeof PetState>;

export interface PetObjManager {
  position: Position;
  dest_position: Position;
  state: PetState;
  pet: Npc;
}

export const SkillType = {
  Damage: 0,
  Debuff: 1,
  Buff: 2,
} as const;
export type SkillType = ValueOf<typeof SkillType>;

export const SkillTargetType = {
  Target: 0,
  Self: 1,
  SelfOrTarget: 2,
  NoTarget: 3,
} as const;
export type SkillTargetType = ValueOf<typeof SkillTargetType>;

export interface Skill {
  vnum: number;
  name: string;
  id: number;
  type: SkillType;
  range: number;
  area: number;
  cast_time: number;
  cool_time: number;
  mana_cost: number;
  is_ready: boolean;
  target_type: SkillTargetType;
}

export const InventoryTab = {
  Equip: 0,
  Main: 1,
  Etc: 2,
} as const;
export type InventoryTab = ValueOf<typeof InventoryTab>;

export const EquipSlot = {
  MainWeapon: 0,
  Armor: 1,
  Hat: 2,
  Gloves: 3,
  Boots: 4,
  SecondaryWeapon: 5,
  Necklace: 6,
  Ring: 7,
  Bracelet: 8,
  Mask: 9,
  Fairy: 10,
  Amulet: 11,
  Sp: 12,
  BodyCostume: 13,
  HatCostume: 14,
  WeaponCostume: 15,
  WingsCostume: 16,
  Minipet: 17,
} as const;
export type EquipSlot = ValueOf<typeof EquipSlot>;

export interface InvSlot {
  inv_tab: InventoryTab;
  /** 0-based slot index inside the tab. */
  index: number;
  vnum: number;
  quantity: number;
  name: string;
  item_type: number;
  item_subtype: number;
  equip_slot: EquipSlot;
  is_limited: boolean;
}

export interface Friend {
  id: number;
  name: string;
}

export const Job = {
  Adventurer: 0,
  Swordsman: 1,
  Archer: 2,
  Mage: 3,
  Fighter: 4,
} as const;
export type Job = ValueOf<typeof Job>;

export interface CharacterSlot {
  is_created: boolean;
  name: string;
  /** `-1` for an empty slot. */
  job: Job | -1;
}
