import assert from "node:assert/strict";
import { once } from "node:events";
import { afterEach, describe, it } from "node:test";
import {
  EntityType,
  PhoenixApiError,
  PhoenixClient,
  PhoenixConnectionError,
  PhoenixProtocolError,
  PhoenixTimeoutError,
  type Monster,
} from "../src/index.ts";
import {
  delay,
  startFakeBot,
  unusedPort,
  type BotHandler,
  type FakeBot,
} from "./helpers/fake-bot.ts";

const monster: Monster = {
  entity_type: EntityType.Monster,
  id: 1337,
  position: { x: 10, y: 20 },
  direction: 2,
  animation_status: 0,
  speed: 10,
  is_in_combat: false,
  health_percent: 100,
  mana_percent: 100,
  level: 50,
  champion_level: 0,
  current_map_id: 1,
  vnum: 333,
  name: "Kenko",
  race: 0,
  skin_id: 0,
  is_boss: false,
};

let bot: FakeBot | undefined;
let client: PhoenixClient | undefined;

async function setup(
  handler: BotHandler,
  options: { requestTimeout?: number } = {},
): Promise<{ bot: FakeBot; client: PhoenixClient }> {
  bot = await startFakeBot(handler);
  client = await PhoenixClient.connect({ port: bot.port, ...options });
  return { bot, client };
}

afterEach(async () => {
  await client?.close();
  await bot?.close();
  client = undefined;
  bot = undefined;
});

describe("PhoenixClient", () => {
  it("sends the v2 envelope and resolves with the result", async () => {
    const { bot, client } = await setup(() => ({ result: { gold: 1_500_000 } }));

    assert.equal(await client.inventory.getGold(), 1_500_000);
    assert.deepEqual(bot.requests, [
      { service: "InventoryManagerService", method: "getGold", params: {} },
    ]);
  });

  it("unwraps list results and passes entities as targets", async () => {
    const { bot, client } = await setup((request) =>
      request.method === "getMonsters" ? { result: { monsters: [monster] } } : {},
    );

    const [first] = await client.scene.getMonsters();
    assert.deepEqual(first, monster);

    await client.player.attack(first, 42);
    await client.player.attack(null, 7);
    await client.bot.attack(first);

    assert.deepEqual(
      bot.requests.slice(1).map(({ service, method, params }) => ({ service, method, params })),
      [
        {
          service: "PlayerObjManagerService",
          method: "attack",
          params: { entity_type: EntityType.Monster, entity_id: 1337, skill_id: 42 },
        },
        {
          service: "PlayerObjManagerService",
          method: "attack",
          params: { entity_type: 0, entity_id: 0, skill_id: 7 },
        },
        {
          service: "BotControllerService",
          method: "attack",
          params: { entity_type: EntityType.Monster, entity_id: 1337 },
        },
      ],
    );
  });

  it("rejects with PhoenixApiError when the bot answers an error", async () => {
    const { client } = await setup(() => ({
      error: "(SceneManagerService) Could not find monster with id 9",
    }));

    await assert.rejects(client.scene.findMonster(9), (error: unknown) => {
      assert.ok(error instanceof PhoenixApiError);
      assert.equal(error.message, "(SceneManagerService) Could not find monster with id 9");
      assert.equal(error.service, "SceneManagerService");
      assert.equal(error.method, "findMonster");
      return true;
    });
  });

  it("serializes concurrent calls and matches every answer to its call", async () => {
    const { bot, client } = await setup(async (request) => {
      await delay(Math.random() * 5);
      return { result: { visible: request.method === "isServerSelectionVisible" } };
    });

    const results = await Promise.all([
      client.login.isServerSelectionVisible(),
      client.login.isCharacterSelectionVisible(),
      client.login.isServerSelectionVisible(),
      client.login.isCharacterSelectionVisible(),
    ]);

    assert.deepEqual(results, [true, false, true, false]);
    assert.equal(bot.maxInFlight, 1, "the bot must never receive a request before answering");
  });

  it("decodes answers delivered byte by byte, including non-ASCII text", async () => {
    const { client } = await setup(async (_request, socket) => {
      const body = Buffer.from(
        `${JSON.stringify({ status: "ok", result: { friends: [{ id: 1, name: "Ÿüki 🌸" }] } })}\x01`,
      );
      for (const byte of body) {
        socket.write(Buffer.of(byte));
        await new Promise(setImmediate);
      }
      return { noReply: true };
    });

    assert.deepEqual(await client.friends.getFriendList(), [{ id: 1, name: "Ÿüki 🌸" }]);
  });

  it("times out without mismatching the late answer with the next call", async () => {
    let calls = 0;
    const { client } = await setup(
      async () => {
        calls++;
        if (calls === 1) await delay(150);
        return { result: { gold: calls } };
      },
      { requestTimeout: 50 },
    );

    await assert.rejects(client.inventory.getGold(), PhoenixTimeoutError);
    // The first answer (gold: 1) arrives late and must be discarded.
    assert.equal(await client.inventory.getGold({ timeout: 1_000 }), 2);
  });

  it("supports AbortSignal", async () => {
    const { client } = await setup(async () => {
      await delay(100);
      return {};
    });

    const controller = new AbortController();
    const call = client.bot.startFarmingBot({ signal: controller.signal });
    controller.abort();
    await assert.rejects(call, { name: "AbortError" });
  });

  it("does not apply the default timeout to relog()", async () => {
    const { bot, client } = await setup(
      async () => {
        await delay(120);
        return {};
      },
      { requestTimeout: 30 },
    );

    await client.login.relog(1, 2);
    assert.deepEqual(bot.requests[0]?.params, {
      server_index: 1,
      channel_index: 2,
      character_index: -1,
    });
  });

  it("reports invalid JSON as PhoenixProtocolError and stays usable", async () => {
    let calls = 0;
    const { client } = await setup(() =>
      ++calls === 1 ? { raw: "not json\x01" } : { result: { gold: 7 } },
    );

    await assert.rejects(client.inventory.getGold(), PhoenixProtocolError);
    assert.equal(await client.inventory.getGold(), 7);
  });

  it("normalizes dest_pos into dest_position for pets", async () => {
    const pet = { position: { x: 1, y: 2 }, dest_pos: { x: 3, y: 4 }, state: 7, pet: {} };
    const { client } = await setup(() => ({ result: { pets: [pet] } }));

    const [first] = await client.pets.getPets();
    assert.deepEqual(first?.dest_position, { x: 3, y: 4 });
  });

  it("exposes untyped calls through requestRaw()", async () => {
    const { bot, client } = await setup(() => ({ result: { answer: 42 } }));

    assert.deepEqual(await client.requestRaw("FutureService", "newMethod", { a: 1 }), {
      answer: 42,
    });
    assert.deepEqual(bot.requests[0], {
      service: "FutureService",
      method: "newMethod",
      params: { a: 1 },
    });
  });

  it("rejects pending calls and emits 'close' when the bot hangs up", async () => {
    const { client } = await setup(() => ({ hangUp: true }));
    const closed = once(client, "close");

    await assert.rejects(client.inventory.getGold(), PhoenixConnectionError);
    const [error] = (await closed) as [Error | undefined];
    assert.ok(error instanceof PhoenixConnectionError);
    assert.equal(client.connected, false);
    await assert.rejects(client.inventory.getGold(), PhoenixConnectionError);
  });

  it("close() rejects pending calls and emits 'close' without error", async () => {
    const { client } = await setup(() => ({ noReply: true }));
    const closed = once(client, "close");

    const pending = assert.rejects(client.inventory.getGold(), PhoenixConnectionError);
    await delay(10);
    await client.close();

    await pending;
    assert.deepEqual(await closed, [undefined]);
    await client.close(); // idempotent
  });

  // The `await using` syntax itself needs Node >= 24; test the contract it relies on.
  it("implements Symbol.asyncDispose (`await using`)", async () => {
    bot = await startFakeBot(() => ({}));
    const scoped = await PhoenixClient.connect(bot.port);
    assert.equal(scoped.connected, true);
    await scoped[Symbol.asyncDispose]();
    assert.equal(scoped.connected, false);
  });

  it("fails to connect with PhoenixConnectionError when nothing listens", async () => {
    await assert.rejects(PhoenixClient.connect(await unusedPort()), PhoenixConnectionError);
  });

  it("rejects invalid ports", async () => {
    await assert.rejects(PhoenixClient.connect(0), TypeError);
    await assert.rejects(PhoenixClient.connect(70_000), TypeError);
  });
});
