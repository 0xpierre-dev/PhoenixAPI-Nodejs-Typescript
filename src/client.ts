import { EventEmitter } from "node:events";
import { Connection, type ConnectionOptions, type RequestOptions } from "./connection.ts";
import { PhoenixError } from "./errors.ts";
import { findBots } from "./finder.ts";
import type { MethodName, MethodParams, MethodResult, ServiceName } from "./schema.ts";
import { BotControllerService } from "./services/bot-controller.ts";
import { FriendService } from "./services/friends.ts";
import { InventoryService } from "./services/inventory.ts";
import { LoginService } from "./services/login.ts";
import { PacketService } from "./services/packets.ts";
import { PetService } from "./services/pets.ts";
import { PlayerService } from "./services/player.ts";
import { SceneService } from "./services/scene.ts";
import type { Requester } from "./services/service.ts";
import { SkillService } from "./services/skills.ts";

export type PhoenixClientOptions = ConnectionOptions;

export interface ConnectByNameOptions extends Omit<ConnectionOptions, "port"> {
  /** Maximum time allowed to list the bot windows, in ms. @default 15000 */
  readonly findTimeout?: number;
}

export interface PhoenixClientEvents {
  /** Emitted once when the connection closes: `error` is `undefined` after `client.close()`. */
  close: [error: Error | undefined];
}

/**
 * Client for one PhoenixBot instance.
 *
 * ```ts
 * await using client = await PhoenixClient.connect({ port: 11111 });
 * const monsters = await client.scene.getMonsters();
 * await client.player.attack(monsters[0], skillId);
 * ```
 *
 * Calls can be made concurrently: they are queued and sent one at a time, as the
 * protocol requires. To run independent workloads in parallel (e.g. a packet
 * logger next to a combat loop), open one client per workload.
 */
export class PhoenixClient
  extends EventEmitter<PhoenixClientEvents>
  implements Requester, AsyncDisposable
{
  /** Farming bot, minigame bot and settings. */
  readonly bot: BotControllerService;
  /** Your character. */
  readonly player: PlayerService;
  /** Players, monsters, NPCs and items on the map. */
  readonly scene: SceneService;
  /** Pets and partner. */
  readonly pets: PetService;
  /** Player, pet and partner skills. */
  readonly skills: SkillService;
  /** Gold, inventory and items. */
  readonly inventory: InventoryService;
  /** Packet capture and injection. */
  readonly packets: PacketService;
  /** Friend list and minilands. */
  readonly friends: FriendService;
  /** Logout, server / channel / character selection. */
  readonly login: LoginService;

  readonly #connection: Connection;

  /** Connects to the bot listening on `options.port` (or on the given port number). */
  static async connect(options: PhoenixClientOptions | number): Promise<PhoenixClient> {
    const resolved = typeof options === "number" ? { port: options } : options;
    // The close callback is registered before the client exists.
    const ref: { client?: PhoenixClient } = {};
    const connection = await Connection.open(resolved, (error) => {
      ref.client?.emit("close", error);
    });
    ref.client = new PhoenixClient(connection);
    return ref.client;
  }

  /**
   * Finds the bot playing `characterName` among the running bots and connects to
   * it (Windows only, see `findBots()`).
   */
  static async connectByName(
    characterName: string,
    options: ConnectByNameOptions = {},
  ): Promise<PhoenixClient> {
    const clients = await PhoenixClient.connectByNames([characterName], options);
    const client = clients.get(characterName);
    if (client === undefined)
      throw new PhoenixError(`No running PhoenixBot found for: ${characterName}`);
    return client;
  }

  /**
   * Connects to the bots playing each of `characterNames` (Windows only).
   * Rejects, without leaving any connection open, if one of them is not found.
   */
  static async connectByNames(
    characterNames: readonly string[],
    options: ConnectByNameOptions = {},
  ): Promise<Map<string, PhoenixClient>> {
    const { findTimeout, ...connectionOptions } = options;
    const bots = await findBots({
      ...(findTimeout === undefined ? {} : { timeout: findTimeout }),
      ...(options.signal ? { signal: options.signal } : {}),
    });
    if (bots.length === 0) throw new PhoenixError("No running PhoenixBot was found");

    // Ask every bot for its character name in parallel.
    const identified = await Promise.allSettled(
      bots.map(async ({ port }) => {
        const client = await PhoenixClient.connect({ ...connectionOptions, port });
        try {
          const { player } = await client.player.getPlayerObjManager();
          return { name: player.name, client };
        } catch (error) {
          await client.close();
          throw error;
        }
      }),
    );

    const wanted = new Set(characterNames);
    const found = new Map<string, PhoenixClient>();
    const unused: PhoenixClient[] = [];

    for (const outcome of identified) {
      if (outcome.status !== "fulfilled") continue;
      const { name, client } = outcome.value;
      if (wanted.has(name) && !found.has(name)) found.set(name, client);
      else unused.push(client);
    }

    const missing = characterNames.filter((name) => !found.has(name));
    if (missing.length > 0) unused.push(...found.values());
    await Promise.all(unused.map((client) => client.close()));

    if (missing.length > 0) {
      throw new PhoenixError(`No running PhoenixBot found for: ${missing.join(", ")}`);
    }
    return found;
  }

  private constructor(connection: Connection) {
    super();
    this.#connection = connection;

    this.bot = new BotControllerService(this);
    this.player = new PlayerService(this);
    this.scene = new SceneService(this);
    this.pets = new PetService(this);
    this.skills = new SkillService(this);
    this.inventory = new InventoryService(this);
    this.packets = new PacketService(this);
    this.friends = new FriendService(this);
    this.login = new LoginService(this);
  }

  get host(): string {
    return this.#connection.host;
  }

  get port(): number {
    return this.#connection.port;
  }

  /** `false` once the connection is closing or closed. */
  get connected(): boolean {
    return this.#connection.isOpen;
  }

  /** Typed call to any method of the API. Prefer the service wrappers (`client.scene`...). */
  request<S extends ServiceName, M extends MethodName<S>>(
    service: S,
    method: M,
    params: MethodParams<S, M>,
    options?: RequestOptions,
  ): Promise<MethodResult<S, M>> {
    return this.#connection.request(service, method, params, options) as Promise<
      MethodResult<S, M>
    >;
  }

  /** Untyped call, for methods added to the bot after this library was released. */
  requestRaw(
    service: string,
    method: string,
    params: object = {},
    options?: RequestOptions,
  ): Promise<unknown> {
    return this.#connection.request(service, method, params, options);
  }

  /**
   * Closes the packet listeners (unsubscribing them from the bot), then the
   * connection. Pending calls are rejected with a `PhoenixConnectionError`.
   */
  async close(): Promise<void> {
    if (this.#connection.isOpen) await this.packets.closeListeners();
    await this.#connection.close();
  }

  [Symbol.asyncDispose](): Promise<void> {
    return this.close();
  }
}
