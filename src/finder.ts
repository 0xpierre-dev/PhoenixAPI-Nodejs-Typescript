import { execFile } from "node:child_process";
import { PhoenixError } from "./errors.ts";

export interface BotWindow {
  /** TCP port the bot's API listens on. */
  readonly port: number;
  /** Full title of the bot window. */
  readonly title: string;
}

export interface FindBotsOptions {
  /** Maximum time allowed to list the windows, in ms. @default 15000 */
  readonly timeout?: number;
  /** Aborts the search. */
  readonly signal?: AbortSignal;
}

const WINDOW_MARKER = "- Phoenix Bot";
const PORT_PATTERN = /Bot:\d+ (\d+)/;

/**
 * Extracts the API port from a bot window title, as the official Python client
 * does: the title contains `- Phoenix Bot` and `Bot:<n> <port>`.
 * Returns `undefined` for any other window.
 */
export function parseBotWindowTitle(title: string): BotWindow | undefined {
  if (!title.includes(WINDOW_MARKER)) return undefined;

  const match = PORT_PATTERN.exec(title);
  const port = match?.[1] === undefined ? Number.NaN : Number(match[1]);
  if (!Number.isInteger(port) || port <= 0 || port > 65_535) return undefined;

  return { port, title };
}

// Enumerates every top-level window title with EnumWindows (like the Python
// client) and keeps only the PhoenixBot ones.
const ENUM_WINDOWS_SCRIPT = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class PhoenixBotWindows {
  private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowTextW(IntPtr hWnd, StringBuilder text, int maxCount);
  [DllImport("user32.dll")] private static extern int GetWindowTextLengthW(IntPtr hWnd);
  public static List<string> Titles() {
    var titles = new List<string>();
    EnumWindows((hWnd, lParam) => {
      int length = GetWindowTextLengthW(hWnd);
      if (length > 0) {
        var text = new StringBuilder(length + 1);
        GetWindowTextW(hWnd, text, text.Capacity);
        titles.Add(text.ToString());
      }
      return true;
    }, IntPtr.Zero);
    return titles;
  }
}
'@
[PhoenixBotWindows]::Titles() | Where-Object { $_.Contains('${WINDOW_MARKER}') }
`;

/** Lists the titles of the visible PhoenixBot windows (Windows only). */
function listBotWindowTitles(options: FindBotsOptions): Promise<string[]> {
  const encodedScript = Buffer.from(ENUM_WINDOWS_SCRIPT, "utf16le").toString("base64");

  return new Promise((resolve, reject) => {
    execFile(
      "powershell.exe",
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", encodedScript],
      {
        windowsHide: true,
        timeout: options.timeout ?? 15_000,
        encoding: "utf8",
        ...(options.signal ? { signal: options.signal } : {}),
      },
      (error, stdout, stderr) => {
        if (error) {
          reject(
            new PhoenixError(
              `Could not list the PhoenixBot windows${stderr ? `: ${stderr.trim()}` : ""}`,
              { cause: error },
            ),
          );
          return;
        }
        resolve(stdout.split(/\r?\n/));
      },
    );
  });
}

/**
 * Finds the running PhoenixBot instances and their API ports by reading the bot
 * window titles. Windows only (the bot only runs there).
 */
export async function findBots(options: FindBotsOptions = {}): Promise<BotWindow[]> {
  if (process.platform !== "win32") {
    throw new PhoenixError("findBots() is only supported on Windows");
  }

  const bots = new Map<number, BotWindow>();
  for (const title of await listBotWindowTitles(options)) {
    const bot = parseBotWindowTitle(title.trim());
    if (bot !== undefined && !bots.has(bot.port)) bots.set(bot.port, bot);
  }
  return [...bots.values()];
}
