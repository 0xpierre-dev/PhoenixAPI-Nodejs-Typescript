// Lists the running bots with their port and character (Windows only).
//   node examples/list-bots.ts
import { findBots, PhoenixClient } from "../src/index.ts";

const bots = await findBots();
if (bots.length === 0) console.log("No running PhoenixBot found.");

await Promise.all(
  bots.map(async ({ port }) => {
    try {
      const client = await PhoenixClient.connect(port);
      try {
        const { player } = await client.player.getPlayerObjManager();
        console.log(`port ${port}: ${player.name} (map ${player.current_map_id})`);
      } finally {
        await client.close();
      }
    } catch (error) {
      console.log(`port ${port}: unreachable (${(error as Error).message})`);
    }
  }),
);
