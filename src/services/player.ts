import type { RequestOptions } from "../connection.ts";
import type { PlayerObjManager, Target } from "../entities.ts";
import { Service, toTargetParams, type Requester } from "./service.ts";

/** Your character: state, movement, skills, pick-up and targeting. */
export class PlayerService extends Service<"PlayerObjManagerService"> {
  constructor(requester: Requester) {
    super(requester, "PlayerObjManagerService");
  }

  /** Returns your character's position, destination, state and player info. */
  getPlayerObjManager(options?: RequestOptions): Promise<PlayerObjManager> {
    return this.call("getPlayerObjManager", {}, options);
  }

  /** Walks to the given map coordinates. */
  walk(x: number, y: number, options?: RequestOptions): Promise<void> {
    return this.run("walk", { x, y }, options);
  }

  /**
   * Resets the player state as if you clicked on the ground: the arrow above the
   * target goes from red (attacking) to yellow (not attacking).
   */
  resetPlayerState(options?: RequestOptions): Promise<void> {
    return this.run("resetPlayerState", {}, options);
  }

  /**
   * Uses a skill on a target. Pass `null` as target for skills that do not need one.
   * @param skillId the skill `id` (not its `vnum`), see `client.skills.getSkills()`.
   */
  attack(target: Target | null, skillId: number, options?: RequestOptions): Promise<void> {
    return this.run("attack", { ...toTargetParams(target), skill_id: skillId }, options);
  }

  /** Walks to an item on the ground and picks it up. */
  pickup(itemId: number, options?: RequestOptions): Promise<void> {
    return this.run("pickup", { item_id: itemId }, options);
  }

  /** Walks to and collects an NPC such as Fragrant Grass, Ice Flower or Lettuce. */
  collect(npcId: number, options?: RequestOptions): Promise<void> {
    return this.run("collect", { npc_id: npcId }, options);
  }

  /**
   * Targets an entity (shows the target widget in game). Not required to attack,
   * but recommended before attacking a new entity, as a human player would.
   */
  target(target: Target, options?: RequestOptions): Promise<void> {
    return this.run("target", toTargetParams(target), options);
  }
}
