// Logs the packets exchanged with the game server. Stop with Ctrl+C.
//   node examples/packet-logger.ts --port 11111
import { connectFromArgs } from "./connect.ts";

// Noisy packets you usually don't want to see.
const IGNORED_SEND = new Set(["ncif", "ptctl"]);
const IGNORED_RECV = new Set(["mv", "eff", "pst", "st", "cond"]);

const client = await connectFromArgs();
const stop = new AbortController();
process.once("SIGINT", () => {
  stop.abort();
});

const listener = await client.packets.listen({
  signal: stop.signal,
  filter: ({ direction, header }) =>
    !(direction === "send" ? IGNORED_SEND : IGNORED_RECV).has(header),
});

const time = (): string => new Date().toLocaleTimeString("en-GB", { hour12: false });

try {
  for await (const packet of listener) {
    console.log(`[${time()}] [${packet.direction.toUpperCase()}] ${packet.raw}`);

    // Packets can also be injected: answer "ping" said in the chat with a fake "pong".
    if (packet.direction === "send" && packet.raw === "say ping") {
      await client.packets.recv("spk 1 1 5 Phoenix pong");
    }
  }
} finally {
  await client.close(); // also unsubscribes the listener from the bot
}
