import type {
  CharacterSlot,
  Friend,
  InvSlot,
  InventoryTab,
  Item,
  MapGrid,
  Monster,
  Npc,
  PetObjManager,
  PetState,
  Player,
  PlayerObjManager,
  Skill,
  EntityType,
} from "./entities.ts";

/**
 * Wire-level description of every service and method of the PhoenixBot API:
 * the exact `params` sent and the `result` received. It powers the type safety
 * of `client.request()` and of every service wrapper.
 */

/** No params / the `{}` result of methods that only perform an action. */
type Empty = Record<string, never>;

/** `entity_type` / `entity_id` of `0` mean "no target" (self buffs, AoE around you...). */
interface TargetParams {
  entity_type: EntityType | 0;
  entity_id: number;
}

interface Method<P, R> {
  params: P;
  result: R;
}

export interface PhoenixApiSchema {
  BotControllerService: {
    startFarmingBot: Method<Empty, Empty>;
    stopFarmingBot: Method<Empty, Empty>;
    continueFarmingBot: Method<Empty, Empty>;
    startMinigameBot: Method<Empty, Empty>;
    stopMinigameBot: Method<Empty, Empty>;
    loadSettings: Method<{ ini_file_path: string }, Empty>;
    attack: Method<TargetParams, Empty>;
  };
  PlayerObjManagerService: {
    getPlayerObjManager: Method<Empty, PlayerObjManager>;
    walk: Method<{ x: number; y: number }, Empty>;
    resetPlayerState: Method<Empty, Empty>;
    attack: Method<TargetParams & { skill_id: number }, Empty>;
    pickup: Method<{ item_id: number }, Empty>;
    collect: Method<{ npc_id: number }, Empty>;
    target: Method<TargetParams, Empty>;
  };
  SceneManagerService: {
    getPlayers: Method<Empty, { players: Player[] }>;
    getMonsters: Method<Empty, { monsters: Monster[] }>;
    getItems: Method<Empty, { items: Item[] }>;
    getNpcs: Method<Empty, { npcs: Npc[] }>;
    findPlayer: Method<{ id: number }, Player>;
    findMonster: Method<{ id: number }, Monster>;
    findItem: Method<{ id: number }, Item>;
    findNpc: Method<{ id: number }, Npc>;
    getAllBosses: Method<Empty, { bosses: Monster[] }>;
    getMapGrid: Method<Empty, MapGrid>;
  };
  PetManagerService: {
    getPets: Method<Empty, { pets: PetObjManager[] }>;
    getCurrentPet: Method<Empty, PetObjManager>;
    getCurrentPartner: Method<Empty, PetObjManager>;
    setPetState: Method<{ pet_id: number; state: PetState }, Empty>;
    walk: Method<{ x: number; y: number }, Empty>;
    autoAttack: Method<TargetParams, Empty>;
    petAttack: Method<TargetParams & { skill_id: number }, Empty>;
    partnerAttack: Method<TargetParams & { skill_id: number }, Empty>;
  };
  SkillManagerService: {
    getSkills: Method<Empty, { skills: Skill[] }>;
    findSkillFromId: Method<{ id: number }, Skill>;
    findSkillFromVnum: Method<{ vnum: number }, Skill>;
    getPetSkills: Method<Empty, { skills: Skill[] }>;
    findPetSkillFromId: Method<{ id: number }, Skill>;
    findPetSkillFromVnum: Method<{ vnum: number }, Skill>;
    getPartnerSkills: Method<Empty, { skills: Skill[] }>;
    findPartnerSkillFromId: Method<{ id: number }, Skill>;
    findPartnerSkillFromVnum: Method<{ vnum: number }, Skill>;
  };
  InventoryManagerService: {
    getGold: Method<Empty, { gold: number }>;
    getEquipTab: Method<Empty, { inv_slots: InvSlot[] }>;
    getMainTab: Method<Empty, { inv_slots: InvSlot[] }>;
    getEtcTab: Method<Empty, { inv_slots: InvSlot[] }>;
    getInventorySlot: Method<{ inv_tab: InventoryTab; slot_index: number }, InvSlot>;
    findItem: Method<{ vnum: number }, InvSlot>;
    useItem: Method<{ vnum: number }, Empty>;
    useItemOnTarget: Method<TargetParams & { vnum: number }, Empty>;
  };
  PacketManagerService: {
    subscribe: Method<{ id: string }, Empty>;
    unsubscribe: Method<{ id: string }, Empty>;
    getPendingSendPackets: Method<{ id: string }, { packets: string[] }>;
    getPendingRecvPackets: Method<{ id: string }, { packets: string[] }>;
    send: Method<{ packet: string }, Empty>;
    recv: Method<{ packet: string }, Empty>;
  };
  FriendManagerService: {
    getFriendList: Method<Empty, { friends: Friend[] }>;
    joinMiniland: Method<{ friend_id: number }, Empty>;
  };
  LoginService: {
    logout: Method<Empty, Empty>;
    isServerSelectionVisible: Method<Empty, { visible: boolean }>;
    isCharacterSelectionVisible: Method<Empty, { visible: boolean }>;
    getCharacterSlots: Method<Empty, { character_slots: CharacterSlot[] }>;
    selectLanguage: Method<{ lang_index: number }, Empty>;
    selectServer: Method<{ server_index: number }, Empty>;
    selectChannel: Method<{ channel_index: number }, Empty>;
    selectCharacter: Method<{ character_index: number }, Empty>;
    relog: Method<{ server_index: number; channel_index: number; character_index: number }, Empty>;
  };
}

export type ServiceName = keyof PhoenixApiSchema;
export type MethodName<S extends ServiceName> = keyof PhoenixApiSchema[S] & string;

type MethodSpec<S extends ServiceName, M extends MethodName<S>> = PhoenixApiSchema[S][M];

export type MethodParams<S extends ServiceName, M extends MethodName<S>> =
  MethodSpec<S, M> extends Method<infer P, unknown> ? P : never;

export type MethodResult<S extends ServiceName, M extends MethodName<S>> =
  MethodSpec<S, M> extends Method<unknown, infer R> ? R : never;
