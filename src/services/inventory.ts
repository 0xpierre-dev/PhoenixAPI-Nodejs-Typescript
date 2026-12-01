import type { RequestOptions } from "../connection.ts";
import type { InvSlot, InventoryTab, Target } from "../entities.ts";
import { Service, toTargetParams, type Requester } from "./service.ts";

/** Gold, inventory tabs and item usage. */
export class InventoryService extends Service<"InventoryManagerService"> {
  constructor(requester: Requester) {
    super(requester, "InventoryManagerService");
  }

  async getGold(options?: RequestOptions): Promise<number> {
    return (await this.call("getGold", {}, options)).gold;
  }

  async getEquipTab(options?: RequestOptions): Promise<InvSlot[]> {
    return (await this.call("getEquipTab", {}, options)).inv_slots;
  }

  async getMainTab(options?: RequestOptions): Promise<InvSlot[]> {
    return (await this.call("getMainTab", {}, options)).inv_slots;
  }

  async getEtcTab(options?: RequestOptions): Promise<InvSlot[]> {
    return (await this.call("getEtcTab", {}, options)).inv_slots;
  }

  /** Returns one slot of a tab (`slotIndex` is 0-based). */
  getInventorySlot(
    tab: InventoryTab,
    slotIndex: number,
    options?: RequestOptions,
  ): Promise<InvSlot> {
    return this.call("getInventorySlot", { inv_tab: tab, slot_index: slotIndex }, options);
  }

  /** Finds the slot holding an item. Rejects with `PhoenixApiError` if you don't have it. */
  findItem(vnum: number, options?: RequestOptions): Promise<InvSlot> {
    return this.call("findItem", { vnum }, options);
  }

  /** Uses an item. Rejects with `PhoenixApiError` if you don't have it. */
  useItem(vnum: number, options?: RequestOptions): Promise<void> {
    return this.run("useItem", { vnum }, options);
  }

  /** Uses an item on a target. Rejects with `PhoenixApiError` if the item or target is missing. */
  useItemOnTarget(vnum: number, target: Target, options?: RequestOptions): Promise<void> {
    return this.run("useItemOnTarget", { vnum, ...toTargetParams(target) }, options);
  }
}
