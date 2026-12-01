import { parseArgs } from "node:util";
import { PhoenixClient } from "../src/index.ts";

/**
 * Shared by the examples: connects with `--port <port>` or `--name <character>`
 * (also readable from the PHOENIX_PORT / PHOENIX_CHARACTER environment variables).
 */
export async function connectFromArgs(): Promise<PhoenixClient> {
  const { values } = parseArgs({
    options: {
      port: { type: "string", short: "p", default: process.env.PHOENIX_PORT },
      name: { type: "string", short: "n", default: process.env.PHOENIX_CHARACTER },
    },
  });

  if (values.port !== undefined) return PhoenixClient.connect(Number(values.port));
  if (values.name !== undefined) return PhoenixClient.connectByName(values.name);

  console.error("Usage: node examples/<example>.ts --port <port> | --name <character>");
  process.exit(1);
}
