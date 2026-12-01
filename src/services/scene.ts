import type { RequestOptions } from "../connection.ts";
import type { Item, MapGrid, Monster, Npc, Player } from "../entities.ts";
import { Service, type Requester } from "./service.ts";

/**
 * Everything on the current map. The `find*` methods reject with a
 * `PhoenixApiError` when the entity is not on the map.
 */
export class SceneService extends Service<"SceneManagerService"> {
  constructor(requester: Requester) {
    super(requester, "SceneManagerService");
  }

  async getPlayers(options?: RequestOptions): Promise<Player[]> {
    return (await this.call("getPlayers", {}, options)).players;
  }

  async getMonsters(options?: RequestOptions): Promise<Monster[]> {
    return (await this.call("getMonsters", {}, options)).monsters;
  }

  /** Items lying on the ground. */
  async getItems(options?: RequestOptions): Promise<Item[]> {
    return (await this.call("getItems", {}, options)).items;
  }

  async getNpcs(options?: RequestOptions): Promise<Npc[]> {
    return (await this.call("getNpcs", {}, options)).npcs;
  }

  async getAllBosses(options?: RequestOptions): Promise<Monster[]> {
    return (await this.call("getAllBosses", {}, options)).bosses;
  }

  findPlayer(id: number, options?: RequestOptions): Promise<Player> {
    return this.call("findPlayer", { id }, options);
  }

  findMonster(id: number, options?: RequestOptions): Promise<Monster> {
    return this.call("findMonster", { id }, options);
  }

  findItem(id: number, options?: RequestOptions): Promise<Item> {
    return this.call("findItem", { id }, options);
  }

  findNpc(id: number, options?: RequestOptions): Promise<Npc> {
    return this.call("findNpc", { id }, options);
  }

  /** Walkability grid of the current map (`Cell.Walkable` = 0, obstacles = 1 or 2). */
  getMapGrid(options?: RequestOptions): Promise<MapGrid> {
    return this.call("getMapGrid", {}, options);
  }
}
