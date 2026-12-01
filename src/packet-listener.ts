import { randomUUID } from "node:crypto";
import { toError, type RequestOptions } from "./connection.ts";
import { PhoenixError } from "./errors.ts";

/** `send`: game client → server. `recv`: server → game client. */
export type PacketDirection = "send" | "recv";

export interface Packet {
  readonly direction: PacketDirection;
  /** The packet exactly as captured, e.g. `walk 15 23 1 12`. */
  readonly raw: string;
  /** First token of the packet, e.g. `walk`. */
  readonly header: string;
}

export interface PacketListenerOptions {
  /** Capture packets sent by the game client. @default true */
  readonly send?: boolean;
  /** Capture packets received by the game client. @default true */
  readonly recv?: boolean;
  /**
   * Delay between two polls when the previous poll returned nothing, in ms.
   * Polling continues immediately while packets keep coming. @default 50
   */
  readonly interval?: number;
  /** Polling pauses while this many packets are waiting to be consumed. @default 10000 */
  readonly highWaterMark?: number;
  /** Keeps only the packets for which this returns `true`. */
  readonly filter?: (packet: Packet) => boolean;
  /** Closes the listener when aborted. */
  readonly signal?: AbortSignal;
  /** Subscription id sent to the bot. @default crypto.randomUUID() */
  readonly id?: string;
}

/** The subset of `PacketService` a listener relies on. */
export interface PacketSource {
  subscribe(id: string, options?: RequestOptions): Promise<void>;
  unsubscribe(id: string, options?: RequestOptions): Promise<void>;
  getPendingSendPackets(id: string, options?: RequestOptions): Promise<string[]>;
  getPendingRecvPackets(id: string, options?: RequestOptions): Promise<string[]>;
}

const DEFAULT_INTERVAL = 50;
const DEFAULT_HIGH_WATER_MARK = 10_000;
const UNSUBSCRIBE_TIMEOUT = 2_000;

/**
 * Streams the packets exchanged between the game client and the server.
 *
 * The bot never pushes data: it queues packets per subscription and the client
 * has to poll them. The listener subscribes, polls both queues in a loop
 * (immediately while traffic flows, every `interval` ms when idle), buffers the
 * packets and exposes them as an async iterator. Leaving a `for await` loop, or
 * calling `close()`, unsubscribes so the bot stops buffering for this client.
 *
 * Within one poll, `send` packets are yielded before `recv` packets.
 */
export class PacketListener implements AsyncIterableIterator<Packet>, AsyncDisposable {
  /** Subscription id used with the bot. */
  readonly id: string;

  readonly #source: PacketSource;
  readonly #send: boolean;
  readonly #recv: boolean;
  readonly #interval: number;
  readonly #highWaterMark: number;
  readonly #filter: ((packet: Packet) => boolean) | undefined;
  readonly #signal: AbortSignal | undefined;
  readonly #onAbort = (): void => {
    void this.close();
  };
  readonly #onClosed: (listener: PacketListener) => void;

  #buffer: Packet[] = [];
  #head = 0;
  #waiter:
    | { resolve: (result: IteratorResult<Packet>) => void; reject: (error: Error) => void }
    | undefined;
  #wake: (() => void) | undefined;
  #stopped = false;
  #error: Error | undefined;
  #loop: Promise<void> = Promise.resolve();
  #closing: Promise<void> | undefined;

  /** Subscribes to the bot and starts polling. Prefer `client.packets.listen()`. */
  static async start(
    source: PacketSource,
    options: PacketListenerOptions = {},
    onClosed: (listener: PacketListener) => void = () => undefined,
  ): Promise<PacketListener> {
    const id = options.id ?? randomUUID();
    options.signal?.throwIfAborted();
    await source.subscribe(id, options.signal ? { signal: options.signal } : {});

    const listener = new PacketListener(source, id, options, onClosed);
    listener.#loop = listener.#run();
    return listener;
  }

  private constructor(
    source: PacketSource,
    id: string,
    options: PacketListenerOptions,
    onClosed: (listener: PacketListener) => void,
  ) {
    this.id = id;
    this.#source = source;
    this.#send = options.send ?? true;
    this.#recv = options.recv ?? true;
    this.#interval = options.interval ?? DEFAULT_INTERVAL;
    this.#highWaterMark = Math.max(1, options.highWaterMark ?? DEFAULT_HIGH_WATER_MARK);
    this.#filter = options.filter;
    this.#signal = options.signal;
    this.#onClosed = onClosed;

    if (!this.#send && !this.#recv) {
      throw new TypeError("At least one of `send` or `recv` must be enabled");
    }
    this.#signal?.addEventListener("abort", this.#onAbort, { once: true });
  }

  /** Packets received but not consumed yet. */
  get bufferedPackets(): number {
    return this.#buffer.length - this.#head;
  }

  /** `true` once the listener is closed or failed. */
  get closed(): boolean {
    return this.#stopped;
  }

  [Symbol.asyncIterator](): this {
    return this;
  }

  next(): Promise<IteratorResult<Packet>> {
    const packet = this.#take();
    if (packet !== undefined) return Promise.resolve({ value: packet, done: false });

    if (this.#error !== undefined) {
      const error = this.#error;
      this.#error = undefined;
      return Promise.reject(error);
    }
    if (this.#stopped) return Promise.resolve({ value: undefined, done: true });
    if (this.#waiter !== undefined) {
      return Promise.reject(
        new PhoenixError("PacketListener does not support concurrent next() calls"),
      );
    }

    return new Promise((resolve, reject) => {
      this.#waiter = { resolve, reject };
    });
  }

  /** Called when a `for await` loop exits early: closes the listener. */
  async return(): Promise<IteratorResult<Packet>> {
    await this.close();
    return { value: undefined, done: true };
  }

  /**
   * Stops polling, discards buffered packets and unsubscribes from the bot.
   * Safe to call several times.
   */
  close(): Promise<void> {
    this.#closing ??= this.#shutdown();
    return this.#closing;
  }

  [Symbol.asyncDispose](): Promise<void> {
    return this.close();
  }

  async #run(): Promise<void> {
    try {
      while (!this.#stopped) {
        if (this.bufferedPackets >= this.#highWaterMark) {
          await this.#pause(); // resumed by #take() once the consumer catches up
          continue;
        }

        let received = 0;
        if (this.#send) {
          received += this.#push(await this.#source.getPendingSendPackets(this.id), "send");
        }
        // `closed` is re-read after each await: close() may have been called meanwhile.
        if (this.#recv && !this.closed) {
          received += this.#push(await this.#source.getPendingRecvPackets(this.id), "recv");
        }
        if (received === 0 && !this.closed) {
          await this.#pause(this.#interval);
        }
      }
    } catch (error) {
      if (!this.#stopped) this.#fail(toError(error));
    }
  }

  #push(packets: readonly string[], direction: PacketDirection): number {
    const filter = this.#filter;

    for (const raw of packets) {
      const space = raw.indexOf(" ");
      const packet: Packet = {
        direction,
        raw,
        header: space === -1 ? raw : raw.slice(0, space),
      };
      if (filter !== undefined && !filter(packet)) continue;
      this.#buffer.push(packet);
    }

    if (this.#waiter !== undefined) {
      const packet = this.#take();
      if (packet !== undefined) {
        const waiter = this.#waiter;
        this.#waiter = undefined;
        waiter.resolve({ value: packet, done: false });
      }
    }
    return packets.length;
  }

  #take(): Packet | undefined {
    if (this.#head >= this.#buffer.length) return undefined;

    const packet = this.#buffer[this.#head++];
    if (this.#head === this.#buffer.length) {
      this.#buffer = [];
      this.#head = 0;
    } else if (this.#head >= 1024 && this.#head * 2 >= this.#buffer.length) {
      this.#buffer = this.#buffer.slice(this.#head);
      this.#head = 0;
    }

    if (this.#wake !== undefined && this.bufferedPackets < this.#highWaterMark / 2) {
      this.#wake();
    }
    return packet;
  }

  /** Sleeps for `ms` (or until woken up by `#wake()` when `ms` is omitted). */
  #pause(ms?: number): Promise<void> {
    return new Promise((resolve) => {
      let timer: NodeJS.Timeout | undefined;
      const done = (): void => {
        clearTimeout(timer);
        this.#wake = undefined;
        resolve();
      };
      if (ms !== undefined) timer = setTimeout(done, ms);
      this.#wake = done;
    });
  }

  #stop(): void {
    this.#stopped = true;
    this.#wake?.();
    this.#signal?.removeEventListener("abort", this.#onAbort);
  }

  #fail(error: Error): void {
    this.#stop();
    this.#buffer = [];
    this.#head = 0;
    if (this.#waiter !== undefined) {
      const waiter = this.#waiter;
      this.#waiter = undefined;
      waiter.reject(error);
    } else {
      this.#error = error;
    }
    this.#closing ??= Promise.resolve();
    this.#onClosed(this);
  }

  async #shutdown(): Promise<void> {
    this.#stop();
    await this.#loop;
    this.#buffer = [];
    this.#head = 0;

    try {
      await this.#source.unsubscribe(this.id, { timeout: UNSUBSCRIBE_TIMEOUT });
    } catch {
      // The connection may already be gone; nothing left to clean up on our side.
    }

    if (this.#waiter !== undefined) {
      const waiter = this.#waiter;
      this.#waiter = undefined;
      waiter.resolve({ value: undefined, done: true });
    }
    this.#onClosed(this);
  }
}
