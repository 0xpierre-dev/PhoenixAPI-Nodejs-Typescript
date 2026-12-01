<p align="center">
  <img src=".github/assets/phoenix-logo.png" alt="PhoenixBot" width="160">
</p>

<h3 align="center">PhoenixBot API — Node.js &amp; TypeScript client</h3>

<p align="center">
  Developed by <a href="https://0xpierre.com/"><strong>0xPierre</strong></a>
</p>

A typed, zero-dependency Node.js client for the [PhoenixBot API](https://phoenix-13.gitbook.io/phoenix-docs) (v2).

- **Complete**: every service of the API — bot controller, player, scene, pets, skills, inventory, packets, friends, login.
- **Typed end to end**: requests, results and entities (`Player`, `Monster`, `Skill`, `InvSlot`...).
- **Safe concurrency**: calls can be fired in parallel; they are queued and matched to their answers in order, as the protocol requires.
- **Robust**: per-call timeouts and `AbortSignal`, typed errors, UTF-8 safe framing, clean shutdown.
- **Packet streaming**: `for await (const packet of listener)` with adaptive polling and backpressure.
- **Bot discovery**: find running bots and connect by character name (Windows).

> Using the API requires a Phoenix Premium membership. The previous v1 API (`{"type": …}` messages) is deprecated and no longer supported by this library; the old v1 client remains available in the git history (commit `8e1247c`).

## Requirements

- Node.js **22.18** or newer.
- A running PhoenixBot with the API enabled.

## Installation

```sh
git clone https://github.com/0xpierre-dev/PhoenixAPI-Nodejs-Typescript.git
cd PhoenixAPI-Nodejs-Typescript
npm install
```

## Quick start

```ts
import { PhoenixClient } from "nostale-phoenixbot-nodejs-typescript";

// By port (shown in the bot window title)...
const client = await PhoenixClient.connect({ port: 11111 });
// ...or by character name (Windows):
// const client = await PhoenixClient.connectByName("MyCharacter");

try {
  const { player } = await client.player.getPlayerObjManager();
  console.log(`Hello ${player.name}`);

  const [monster] = await client.scene.getMonsters();
  const skill = await client.skills.findSkillFromVnum(240);

  if (monster) {
    await client.player.target(monster);
    await client.player.attack(monster, skill.id); // entities can be passed directly as targets
  }
  await client.player.attack(null, skill.id); // `null` = no target (self buffs, AoE)
} finally {
  await client.close();
}
```

On Node.js 24+, `await using client = await PhoenixClient.connect(...)` closes the connection automatically at the end of the scope (clients and packet listeners implement `Symbol.asyncDispose`).

## Services

| Property           | Bot service               | Examples                                                                        |
| ------------------ | ------------------------- | ------------------------------------------------------------------------------- |
| `client.bot`       | `BotControllerService`    | `startFarmingBot()`, `stopFarmingBot()`, `loadSettings(path)`, `attack(target)` |
| `client.player`    | `PlayerObjManagerService` | `getPlayerObjManager()`, `walk(x, y)`, `attack(target, skillId)`, `pickup(id)`  |
| `client.scene`     | `SceneManagerService`     | `getMonsters()`, `getPlayers()`, `getItems()`, `findNpc(id)`, `getMapGrid()`    |
| `client.pets`      | `PetManagerService`       | `getPets()`, `setPetState(id, PetState.S)`, `petAttack(target, skillId)`        |
| `client.skills`    | `SkillManagerService`     | `getSkills()`, `findSkillFromVnum(vnum)`, `getPartnerSkills()`                  |
| `client.inventory` | `InventoryManagerService` | `getGold()`, `getMainTab()`, `findItem(vnum)`, `useItem(vnum)`                  |
| `client.packets`   | `PacketManagerService`    | `listen()`, `send(packet)`, `recv(packet)`                                      |
| `client.friends`   | `FriendManagerService`    | `getFriendList()`, `joinMiniland(friendId)`                                     |
| `client.login`     | `LoginService`            | `logout()`, `getCharacterSlots()`, `relog(server, channel, character)`          |

Entities keep the exact field names sent by the bot (`health_percent`, `current_map_id`...). Enumerations are exported as constants: `EntityType`, `Direction`, `PetState`, `SkillType`, `SkillTargetType`, `InventoryTab`, `EquipSlot`, `Job`, `Cell`.

Any method can also be called directly, fully typed: `client.request("SceneManagerService", "findMonster", { id: 42 })`. `client.requestRaw(service, method, params)` is available for methods added to the bot after this release.

## Packets

```ts
const listener = await client.packets.listen({
  filter: (packet) => packet.header !== "mv", // optional
});

for await (const packet of listener) {
  console.log(packet.direction, packet.header, packet.raw); // "recv" "stat" "stat 16258 16108 …"
  if (packet.raw === "say ping") await client.packets.recv("spk 1 1 5 Phoenix pong");
}
```

The bot does not push packets: the listener subscribes and polls them — immediately while traffic flows, every `interval` ms (default 50) when idle — and pauses when you consume slower than they arrive (`highWaterMark`). Leaving the loop, calling `listener.close()` or `client.close()` unsubscribes from the bot.

## Timeouts, cancellation and errors

```ts
import { PhoenixApiError, PhoenixTimeoutError } from "nostale-phoenixbot-nodejs-typescript";

const client = await PhoenixClient.connect({ port: 11111, requestTimeout: 5_000 });

try {
  await client.scene.findMonster(42, { timeout: 1_000, signal: AbortSignal.timeout(2_000) });
} catch (error) {
  if (error instanceof PhoenixApiError) console.log("Not found:", error.message);
  else if (error instanceof PhoenixTimeoutError) console.log("The bot did not answer in time");
  else throw error;
}

client.on("close", (error) => console.log(error ? `Connection lost: ${error.message}` : "Closed"));
```

| Error                    | When                                                                  |
| ------------------------ | --------------------------------------------------------------------- |
| `PhoenixApiError`        | The bot answered `status: "error"` (entity / item / skill not found…) |
| `PhoenixTimeoutError`    | No answer within `timeout` (default 10 s, `0` disables it)            |
| `PhoenixConnectionError` | Could not connect, or the connection was lost / closed                |
| `PhoenixProtocolError`   | Malformed answer from the bot                                         |

All of them extend `PhoenixError`. `login.relog()` has no timeout by default since the bot retries forever when the channel is full.

## Performance notes

The protocol allows a single request in flight per connection, so throughput is bound by the bot's response time. Requests are written as soon as the previous answer arrives, with Nagle's algorithm disabled. To run independent workloads in parallel (for example a packet logger next to a combat loop), open one client per workload.

## Examples

```sh
npm run example:bots                          # list running bots (Windows)
npm run example:hello -- --port 11111         # character summary
npm run example:packetlogger -- --name Hatz   # live packet log
```

## Development

```sh
npm run check   # typecheck + lint + format check + tests
npm run build   # compile to dist/
```

Tests run against an in-process fake bot, so no game or bot is needed.
