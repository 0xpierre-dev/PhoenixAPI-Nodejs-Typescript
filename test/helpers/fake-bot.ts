import { createServer, type AddressInfo, type Server, type Socket } from "node:net";

export interface BotRequest {
  service: string;
  method: string;
  params: Record<string, unknown>;
}

/** What the handler wants the fake bot to do with a request. */
export type BotReply =
  | { result?: unknown }
  | { error: string }
  /** Write these exact bytes (no delimiter added). */
  | { raw: Buffer | string }
  /** Never answer. */
  | { noReply: true }
  /** Close the connection without answering. */
  | { hangUp: true };

export type BotHandler = (request: BotRequest, socket: Socket) => BotReply | Promise<BotReply>;

export interface FakeBot {
  readonly port: number;
  /** Every request received, in order. */
  readonly requests: BotRequest[];
  /** Highest number of requests received while a previous one was still unanswered. */
  readonly maxInFlight: number;
  close(): Promise<void>;
}

/**
 * A minimal PhoenixBot stand-in: parses `\x01`-delimited JSON requests and
 * answers them one at a time, in order, like the real bot.
 */
export async function startFakeBot(handler: BotHandler): Promise<FakeBot> {
  const requests: BotRequest[] = [];
  const sockets = new Set<Socket>();
  let inFlight = 0;
  let maxInFlight = 0;

  const server: Server = createServer((socket) => {
    sockets.add(socket);
    socket.setNoDelay(true);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => undefined);

    let pending = Buffer.alloc(0);
    let chain = Promise.resolve();

    socket.on("data", (chunk: Buffer) => {
      pending = Buffer.concat([pending, chunk]);
      let end = pending.indexOf(0x01);
      while (end !== -1) {
        const request = JSON.parse(pending.subarray(0, end).toString("utf8")) as BotRequest;
        pending = pending.subarray(end + 1);
        end = pending.indexOf(0x01);

        requests.push(request);
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        chain = chain.then(async () => {
          const reply = await handler(request, socket);
          inFlight--;
          if (socket.destroyed) return;
          if ("noReply" in reply) return;
          if ("hangUp" in reply) {
            socket.destroy();
          } else if ("raw" in reply) {
            socket.write(reply.raw);
          } else if ("error" in reply) {
            socket.write(`${JSON.stringify({ status: "error", error_message: reply.error })}\x01`);
          } else {
            socket.write(`${JSON.stringify({ status: "ok", result: reply.result ?? {} })}\x01`);
          }
        });
      }
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  return {
    port,
    requests,
    get maxInFlight() {
      return maxInFlight;
    },
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => {
          resolve();
        });
      }),
  };
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** A port with nothing listening on it. */
export async function unusedPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((resolve) =>
    server.close(() => {
      resolve();
    }),
  );
  return port;
}
