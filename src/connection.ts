import { connect as netConnect, type Socket } from "node:net";
import {
  PhoenixApiError,
  PhoenixConnectionError,
  PhoenixError,
  PhoenixProtocolError,
  PhoenixTimeoutError,
} from "./errors.ts";
import { DEFAULT_MAX_FRAME_SIZE, encodeFrame, FrameDecoder } from "./framing.ts";

export const DEFAULT_HOST = "127.0.0.1";
export const DEFAULT_CONNECT_TIMEOUT = 5_000;
export const DEFAULT_REQUEST_TIMEOUT = 10_000;

export interface ConnectionOptions {
  /** TCP port of the bot (shown in the bot window title, see `findBots()`). */
  readonly port: number;
  /** @default "127.0.0.1" */
  readonly host?: string;
  /** Milliseconds to wait for the TCP connection. `0` disables the timeout. @default 5000 */
  readonly connectTimeout?: number;
  /** Default timeout of every request, in milliseconds. `0` disables it. @default 10000 */
  readonly requestTimeout?: number;
  /** Largest accepted incoming message, in bytes. @default 33554432 (32 MiB) */
  readonly maxFrameSize?: number;
  /** Aborts the connection attempt. */
  readonly signal?: AbortSignal;
}

export interface RequestOptions {
  /** Overrides the client's `requestTimeout` for this call. `0` disables the timeout. */
  readonly timeout?: number;
  /** Rejects the call when aborted. */
  readonly signal?: AbortSignal;
}

interface PendingRequest {
  readonly service: string;
  readonly method: string;
  readonly payload: Buffer;
  readonly resolve: (result: unknown) => void;
  readonly reject: (error: Error) => void;
  settled: boolean;
  timer: NodeJS.Timeout | undefined;
  signal: AbortSignal | undefined;
  onAbort: (() => void) | undefined;
}

/**
 * One TCP connection to a bot.
 *
 * The PhoenixBot protocol has no request ids: the bot answers requests one at a
 * time, in order, and expects the client to wait for each answer. Requests are
 * therefore queued and written one by one; concurrent calls are safe and are
 * served in FIFO order.
 *
 * When a request times out or is aborted while the bot is processing it, its
 * promise is rejected immediately but its slot stays reserved until the late
 * answer arrives (and is discarded), so later answers are never mismatched.
 *
 * @internal
 */
export class Connection {
  readonly host: string;
  readonly port: number;

  readonly #socket: Socket;
  readonly #decoder: FrameDecoder;
  readonly #requestTimeout: number;
  readonly #onClose: (error: Error | undefined) => void;
  readonly #queue: PendingRequest[] = [];
  readonly #closedPromise: Promise<void>;
  #resolveClosed!: () => void;
  #inFlight: PendingRequest | undefined;
  #closing = false;
  #closed = false;
  #failure: Error | undefined;

  /** Opens a connection; resolves once the TCP handshake is done. */
  static open(
    options: ConnectionOptions,
    onClose: (error: Error | undefined) => void = noop,
  ): Promise<Connection> {
    const host = options.host ?? DEFAULT_HOST;
    const { port, signal } = options;
    const connectTimeout = options.connectTimeout ?? DEFAULT_CONNECT_TIMEOUT;

    if (!Number.isInteger(port) || port <= 0 || port > 65_535) {
      return Promise.reject(new TypeError(`Invalid port: ${String(port)}`));
    }
    if (signal?.aborted) {
      return Promise.reject(abortReason(signal));
    }

    return new Promise((resolve, reject) => {
      const socket = netConnect({ host, port, noDelay: true });
      let timer: NodeJS.Timeout | undefined;

      const cleanup = (): void => {
        clearTimeout(timer);
        socket.off("connect", onConnect);
        socket.off("error", onError);
        signal?.removeEventListener("abort", onAbort);
      };
      const fail = (error: Error): void => {
        cleanup();
        socket.destroy();
        reject(error);
      };
      const onConnect = (): void => {
        cleanup();
        resolve(new Connection(socket, host, port, options, onClose));
      };
      const onError = (error: Error): void => {
        fail(
          new PhoenixConnectionError(`Could not connect to the bot at ${host}:${port}`, {
            cause: error,
          }),
        );
      };
      const onAbort = (): void => {
        fail(abortReason(signal));
      };

      if (connectTimeout > 0) {
        timer = setTimeout(() => {
          fail(
            new PhoenixTimeoutError(
              `Timed out after ${connectTimeout} ms while connecting to ${host}:${port}`,
            ),
          );
        }, connectTimeout);
      }
      socket.once("connect", onConnect);
      socket.once("error", onError);
      signal?.addEventListener("abort", onAbort, { once: true });
    });
  }

  private constructor(
    socket: Socket,
    host: string,
    port: number,
    options: ConnectionOptions,
    onClose: (error: Error | undefined) => void,
  ) {
    this.host = host;
    this.port = port;
    this.#socket = socket;
    this.#decoder = new FrameDecoder(options.maxFrameSize ?? DEFAULT_MAX_FRAME_SIZE);
    this.#requestTimeout = options.requestTimeout ?? DEFAULT_REQUEST_TIMEOUT;
    this.#onClose = onClose;
    this.#closedPromise = new Promise((resolve) => {
      this.#resolveClosed = resolve;
    });

    socket.on("data", (chunk: Buffer) => {
      this.#onData(chunk);
    });
    socket.on("error", (error) => {
      this.#failure ??= new PhoenixConnectionError(`Connection to ${host}:${port} failed`, {
        cause: error,
      });
    });
    socket.on("close", () => {
      this.#onSocketClose();
    });
  }

  /** `false` once the connection is closing or closed. */
  get isOpen(): boolean {
    return !this.#closing && !this.#closed;
  }

  /** Number of requests waiting to be sent (excluding the one in flight). */
  get queuedRequests(): number {
    return this.#queue.length;
  }

  /** Sends a request and resolves with its `result` (or `{}` when the bot sends none). */
  request(
    service: string,
    method: string,
    params: unknown,
    options: RequestOptions = {},
  ): Promise<unknown> {
    if (!this.isOpen) {
      return Promise.reject(
        new PhoenixConnectionError("The connection is closed", { cause: this.#failure }),
      );
    }

    const { signal } = options;
    const timeout = options.timeout ?? this.#requestTimeout;

    if (signal?.aborted) {
      return Promise.reject(abortReason(signal));
    }

    let payload: Buffer;
    try {
      payload = encodeFrame(JSON.stringify({ service, method, params }));
    } catch (error) {
      return Promise.reject(toError(error));
    }

    return new Promise((resolve, reject) => {
      const request: PendingRequest = {
        service,
        method,
        payload,
        resolve,
        reject,
        settled: false,
        timer: undefined,
        signal,
        onAbort: undefined,
      };

      if (timeout > 0) {
        request.timer = setTimeout(() => {
          this.#settle(
            request,
            new PhoenixTimeoutError(`${service}.${method} timed out after ${timeout} ms`),
          );
        }, timeout);
      }
      if (signal) {
        request.onAbort = () => {
          this.#settle(request, abortReason(signal));
        };
        signal.addEventListener("abort", request.onAbort, { once: true });
      }

      this.#queue.push(request);
      this.#pump();
    });
  }

  /**
   * Closes the connection. Requests still queued or in flight are rejected with a
   * `PhoenixConnectionError`. Resolves once the socket is fully closed.
   */
  close(): Promise<void> {
    if (!this.#closing && !this.#closed) {
      this.#closing = true;
      this.#failPending(new PhoenixConnectionError("The connection was closed by the client"));
      this.#socket.destroy();
    }
    return this.#closedPromise;
  }

  #pump(): void {
    if (this.#inFlight !== undefined || !this.isOpen) return;

    let next = this.#queue.shift();
    while (next?.settled) next = this.#queue.shift();
    if (next === undefined) return;

    this.#inFlight = next;
    this.#socket.write(next.payload);
  }

  #onData(chunk: Buffer): void {
    try {
      this.#decoder.push(chunk, (frame) => {
        this.#onFrame(frame);
      });
    } catch (error) {
      this.#failure ??= toError(error);
      this.#socket.destroy();
    }
  }

  #onFrame(frame: Buffer): void {
    const request = this.#inFlight;
    this.#inFlight = undefined;

    // The bot never sends unsolicited messages; frames that answer a request that
    // already timed out or was aborted are dropped here.
    if (request !== undefined && !request.settled) {
      this.#resolveFromFrame(request, frame);
    }
    this.#pump();
  }

  #resolveFromFrame(request: PendingRequest, frame: Buffer): void {
    const { service, method } = request;
    let response: unknown;

    try {
      response = JSON.parse(frame.toString("utf8"));
    } catch (error) {
      this.#settle(
        request,
        new PhoenixProtocolError(`Invalid JSON in the response to ${service}.${method}`, {
          cause: error,
        }),
      );
      return;
    }

    if (typeof response !== "object" || response === null) {
      this.#settle(
        request,
        new PhoenixProtocolError(`Unexpected response to ${service}.${method}`),
      );
      return;
    }

    const { status, result, error_message: errorMessage } = response as Record<string, unknown>;

    if (status === "ok") {
      this.#settle(request, undefined, result ?? {});
    } else if (status === "error") {
      const message =
        typeof errorMessage === "string" ? errorMessage : `${service}.${method} failed`;
      this.#settle(request, new PhoenixApiError(message, service, method));
    } else {
      this.#settle(
        request,
        new PhoenixProtocolError(`Unexpected status in the response to ${service}.${method}`),
      );
    }
  }

  #settle(request: PendingRequest, error: Error | undefined, result?: unknown): void {
    if (request.settled) return;
    request.settled = true;
    clearTimeout(request.timer);
    if (request.onAbort) request.signal?.removeEventListener("abort", request.onAbort);

    if (error === undefined) request.resolve(result);
    else request.reject(error);
  }

  #failPending(error: Error): void {
    if (this.#inFlight !== undefined) this.#settle(this.#inFlight, error);
    this.#inFlight = undefined;
    for (const request of this.#queue) this.#settle(request, error);
    this.#queue.length = 0;
  }

  #onSocketClose(): void {
    const closedByClient = this.#closing;
    this.#closing = false;
    this.#closed = true;
    this.#decoder.reset();

    const error = closedByClient
      ? undefined
      : new PhoenixConnectionError(
          this.#failure?.message ?? `The bot closed the connection (${this.host}:${this.port})`,
          { cause: this.#failure },
        );

    if (error) this.#failPending(error);
    this.#resolveClosed();
    this.#onClose(error);
  }
}

function noop(): void {
  // nothing to do
}

/** Normalizes an `AbortSignal` reason into an `Error`. */
export function abortReason(signal: AbortSignal | undefined): Error {
  const reason: unknown = signal?.reason;
  if (reason instanceof Error) return reason;
  return new PhoenixError(typeof reason === "string" ? reason : "The operation was aborted");
}

export function toError(value: unknown): Error {
  return value instanceof Error ? value : new PhoenixError(String(value));
}
