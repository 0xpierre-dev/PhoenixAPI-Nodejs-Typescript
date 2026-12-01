import type { RequestOptions } from "../connection.ts";
import type { Friend } from "../entities.ts";
import { Service, type Requester } from "./service.ts";

export class FriendService extends Service<"FriendManagerService"> {
  constructor(requester: Requester) {
    super(requester, "FriendManagerService");
  }

  async getFriendList(options?: RequestOptions): Promise<Friend[]> {
    return (await this.call("getFriendList", {}, options)).friends;
  }

  /** Joins the miniland of a friend. */
  joinMiniland(friendId: number, options?: RequestOptions): Promise<void> {
    return this.run("joinMiniland", { friend_id: friendId }, options);
  }
}
