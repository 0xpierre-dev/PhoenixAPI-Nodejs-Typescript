import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findBots, parseBotWindowTitle, PhoenixError } from "../src/index.ts";

describe("parseBotWindowTitle", () => {
  it("extracts the API port from a bot window title", () => {
    const title = "[Lv 99(+50) Hatz] - Bot:1 11111 - Phoenix Bot";
    assert.deepEqual(parseBotWindowTitle(title), { port: 11111, title });
  });

  it("ignores other windows", () => {
    assert.equal(parseBotWindowTitle("Bot:1 11111 - Notepad"), undefined);
    assert.equal(parseBotWindowTitle("NosTale - Phoenix Bot"), undefined);
    assert.equal(parseBotWindowTitle("Bot:1 99999 - Phoenix Bot"), undefined);
  });
});

describe("findBots", () => {
  it(
    "lists the bot windows on Windows",
    { skip: process.platform !== "win32" && "Windows only", timeout: 30_000 },
    async () => {
      const bots = await findBots();
      assert.ok(Array.isArray(bots));
      for (const bot of bots) assert.ok(Number.isInteger(bot.port));
    },
  );

  it(
    "is rejected on other platforms",
    { skip: process.platform === "win32" && "non-Windows only" },
    async () => {
      await assert.rejects(findBots(), PhoenixError);
    },
  );
});
