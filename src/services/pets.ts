import type { RequestOptions } from "../connection.ts";
import type { PetObjManager, PetState, Position, Target } from "../entities.ts";
import { Service, toTargetParams, type Requester } from "./service.ts";

/** Your pets and partner: information, states, movement and skills. */
export class PetService extends Service<"PetManagerService"> {
  constructor(requester: Requester) {
    super(requester, "PetManagerService");
  }

  async getPets(options?: RequestOptions): Promise<PetObjManager[]> {
    const { pets } = await this.call("getPets", {}, options);
    for (const pet of pets) normalizePet(pet);
    return pets;
  }

  async getCurrentPet(options?: RequestOptions): Promise<PetObjManager> {
    return normalizePet(await this.call("getCurrentPet", {}, options));
  }

  async getCurrentPartner(options?: RequestOptions): Promise<PetObjManager> {
    return normalizePet(await this.call("getCurrentPartner", {}, options));
  }

  /** Changes the state of a pet (see `PetState`). */
  setPetState(petId: number, state: PetState, options?: RequestOptions): Promise<void> {
    return this.run("setPetState", { pet_id: petId, state }, options);
  }

  /** Walks with all your pets, except those in `PetState.S`. */
  walk(x: number, y: number, options?: RequestOptions): Promise<void> {
    return this.run("walk", { x, y }, options);
  }

  /** Auto-attacks a target with all your pets, except those in `PetState.S`. */
  autoAttack(target: Target, options?: RequestOptions): Promise<void> {
    return this.run("autoAttack", toTargetParams(target), options);
  }

  /** Uses a pet skill. Pass `null` as target for skills that do not need one. */
  petAttack(target: Target | null, skillId: number, options?: RequestOptions): Promise<void> {
    return this.run("petAttack", { ...toTargetParams(target), skill_id: skillId }, options);
  }

  /** Uses a partner skill. Pass `null` as target for skills that do not need one. */
  partnerAttack(target: Target | null, skillId: number, options?: RequestOptions): Promise<void> {
    return this.run("partnerAttack", { ...toTargetParams(target), skill_id: skillId }, options);
  }
}

/**
 * The documentation names the destination `dest_pos` for pets while the player
 * object uses `dest_position`; expose `dest_position` consistently either way.
 */
function normalizePet(pet: PetObjManager): PetObjManager {
  const raw = pet as Omit<PetObjManager, "dest_position"> & {
    dest_position?: Position;
    dest_pos?: Position;
  };
  if (raw.dest_position === undefined && raw.dest_pos !== undefined) {
    raw.dest_position = raw.dest_pos;
  }
  return pet;
}
