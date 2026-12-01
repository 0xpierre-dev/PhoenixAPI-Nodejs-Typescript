import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { PhoenixClient, PhoenixConnectionError, type Packet } from "../src/index.ts";
import { startFakeBot, type BotRequest, type FakeBot } from "./helpers/fake-bot.ts";

/** Fake bot implementing PacketManagerService with per-subscription queues. */
async function startPacketBot(options: { hangUpAfter?: number } = {}): Promise<{
  bot: FakeBot;
  emit: (direction: "send" | "recv", ...packets: string[]) => void;
  subscriptions: Set<string>;
}> {
  const subscriptions = new Set<string>();
  const queues = new Map<string, { send: string[]; recv: string[] }>();
  let polls = 0;

  const bot = await startFakeBot((request: BotRequest) => {
    const id = request.params.id as string;
    switch (request.method) {
      case "subscribe":
        subscriptions.add(id);
        queues.set(id, { send: [], recv: [] });
        return {};
      case "unsubscribe":
        subscriptions.delete(id);
        queues.delete(id);
        return {};
      case "getPendingSendPackets":
      case "getPendingRecvPackets": {
        if (options.hangUpAfter !== undefined && ++polls > options.hangUpAfter) {
          return { hangUp: true };
        }
        const queue = queues.get(id);
        if (!queue) return { error: "(PacketManagerService) Not subscribed" };
        const key = request.method === "getPendingSendPackets" ? "send" : "recv";
        const packets = queue[key];
        queue[key] = [];
        return { result: { packets } };
      }
      default:
        return {};
    }
  });

  const emit = (direction: "send" | "recv", ...packets: string[]): void => {
    for (const queue of queues.values()) queue[direction].push(...packets);
  };
  return { bot, emit, subscriptions };
}

let bot: FakeBot | undefined;
let client: PhoenixClient | undefined;

afterEach(async () => {
  await client?.close();
  await bot?.close();
  client = undefined;
  bot = undefined;
});

async function take(iterator: AsyncIterator<Packet>, count: number): Promise<Packet[]> {
  const packets: Packet[] = [];
  while (packets.length < count) {
    const result = await iterator.next();
    if (result.done === true) break;
    packets.push(result.value);
  }
  return packets;
}

describe("PacketListener", () => {
  it("subscribes, streams send then recv packets, and unsubscribes on break", async () => {
    const fake = await startPacketBot();
    bot = fake.bot;
    client = await PhoenixClient.connect(bot.port);

    const listener = await client.packets.listen({ interval: 5 });
    assert.ok(fake.subscriptions.has(listener.id));

    fake.emit("send", "walk 15 23 1 12");
    fake.emit("recv", "mv 1 5 23 2 10", "stat 16258 16108 4152 7589 0 1458");

    const received: Packet[] = [];
    for await (const packet of listener) {
      received.push(packet);
      if (received.length === 3) break;
    }

    assert.deepEqual(received, [
      { direction: "send", raw: "walk 15 23 1 12", header: "walk" },
      { direction: "recv", raw: "mv 1 5 23 2 10", header: "mv" },
      { direction: "recv", raw: "stat 16258 16108 4152 7589 0 1458", header: "stat" },
    ]);
    assert.equal(listener.closed, true);
    assert.equal(fake.subscriptions.size, 0, "break must unsubscribe");
  });

  it("applies the filter and the direction options", async () => {
    const fake = await startPacketBot();
    bot = fake.bot;
    client = await PhoenixClient.connect(bot.port);

    await using listener = await client.packets.listen({
      interval: 5,
      send: false,
      filter: (packet) => packet.header !== "mv",
    });

    fake.emit("send", "walk 1 1 1 1");
    fake.emit("recv", "mv 1 2 3", "pulse 5160 0", "single");

    assert.deepEqual(
      (await take(listener, 2)).map((packet) => packet.raw),
      ["pulse 5160 0", "single"],
    );
    assert.equal(
      bot.requests.some((request) => request.method === "getPendingSendPackets"),
      false,
    );
  });

  it("is closed (and unsubscribed) by client.close()", async () => {
    const fake = await startPacketBot();
    bot = fake.bot;
    client = await PhoenixClient.connect(bot.port);

    const listener = await client.packets.listen({ interval: 5 });
    const next = listener.next();
    await client.close();

    assert.deepEqual(await next, { value: undefined, done: true });
    assert.equal(fake.subscriptions.size, 0);
  });

  it("throws from the iterator when the connection is lost", async () => {
    const fake = await startPacketBot({ hangUpAfter: 3 });
    bot = fake.bot;
    client = await PhoenixClient.connect(bot.port);

    const listener = await client.packets.listen({ interval: 5 });
    await assert.rejects(async () => {
      for await (const packet of listener) assert.ok(packet);
    }, PhoenixConnectionError);
  });

  it("pauses polling while the consumer is behind (highWaterMark)", async () => {
    const fake = await startPacketBot();
    bot = fake.bot;
    client = await PhoenixClient.connect(bot.port);

    await using listener = await client.packets.listen({ interval: 5, highWaterMark: 4 });
    fake.emit("recv", ...Array.from({ length: 10 }, (_, i) => `p ${i}`));

    // Let the listener poll; it must stop polling once 4+ packets are buffered.
    await new Promise((resolve) => setTimeout(resolve, 50));
    const pollsWhileFull = bot.requests.length;
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(bot.requests.length, pollsWhileFull, "no polling while the buffer is full");
    assert.equal(listener.bufferedPackets, 10);

    const packets = await take(listener, 10);
    assert.deepEqual(
      packets.map((packet) => packet.raw),
      Array.from({ length: 10 }, (_, i) => `p ${i}`),
    );
  });
});
