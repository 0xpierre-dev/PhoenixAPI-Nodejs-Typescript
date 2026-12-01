import type { RequestOptions } from "../connection.ts";
import {
  PacketListener,
  type PacketListenerOptions,
  type PacketSource,
} from "../packet-listener.ts";
import { Service, type Requester } from "./service.ts";

/**
 * Network traffic between the game client and the game server: read it with
 * `listen()`, inject your own packets with `send()` / `recv()`.
 */
export class PacketService extends Service<"PacketManagerService"> implements PacketSource {
  readonly #listeners = new Set<PacketListener>();

  constructor(requester: Requester) {
    super(requester, "PacketManagerService");
  }

  /** Sends a packet to the game server, e.g. `u_s 0 3 2432`. */
  send(packet: string, options?: RequestOptions): Promise<void> {
    return this.run("send", { packet }, options);
  }

  /** Makes the game client believe it received this packet from the server. */
  recv(packet: string, options?: RequestOptions): Promise<void> {
    return this.run("recv", { packet }, options);
  }

  /**
   * Subscribes, then streams packets until the listener is closed:
   *
   * ```ts
   * for await (const packet of await client.packets.listen()) {
   *   console.log(packet.direction, packet.raw);
   * }
   * ```
   */
  async listen(options?: PacketListenerOptions): Promise<PacketListener> {
    const listener = await PacketListener.start(this, options, (closed) => {
      this.#listeners.delete(closed);
    });
    if (!listener.closed) this.#listeners.add(listener);
    return listener;
  }

  /** Closes every active listener (used by `client.close()`). */
  async closeListeners(): Promise<void> {
    await Promise.all(Array.from(this.#listeners, (listener) => listener.close()));
  }

  // Low-level subscription API (used by `listen()`).

  /** Asks the bot to start buffering packets for this subscription id. */
  subscribe(id: string, options?: RequestOptions): Promise<void> {
    return this.run("subscribe", { id }, options);
  }

  /** Releases the bot-side buffers of this subscription id. */
  unsubscribe(id: string, options?: RequestOptions): Promise<void> {
    return this.run("unsubscribe", { id }, options);
  }

  /** Returns and clears the packets sent by the game client since the last call. */
  async getPendingSendPackets(id: string, options?: RequestOptions): Promise<string[]> {
    return (await this.call("getPendingSendPackets", { id }, options)).packets;
  }

  /** Returns and clears the packets received by the game client since the last call. */
  async getPendingRecvPackets(id: string, options?: RequestOptions): Promise<string[]> {
    return (await this.call("getPendingRecvPackets", { id }, options)).packets;
  }
}
