import type { RequestOptions } from "../connection.ts";
import type { Target } from "../entities.ts";
import { Service, toTargetParams, type Requester } from "./service.ts";

/** Controls the bot itself: farming bot, minigame bot and settings. */
export class BotControllerService extends Service<"BotControllerService"> {
  constructor(requester: Requester) {
    super(requester, "BotControllerService");
  }

  /** Starts the farming bot, like pressing the Start button. */
  startFarmingBot(options?: RequestOptions): Promise<void> {
    return this.run("startFarmingBot", {}, options);
  }

  /** Stops the farming bot, like pressing the Stop button. */
  stopFarmingBot(options?: RequestOptions): Promise<void> {
    return this.run("stopFarmingBot", {}, options);
  }

  /** Resumes the farming bot, like pressing the Continue button. */
  continueFarmingBot(options?: RequestOptions): Promise<void> {
    return this.run("continueFarmingBot", {}, options);
  }

  startMinigameBot(options?: RequestOptions): Promise<void> {
    return this.run("startMinigameBot", {}, options);
  }

  stopMinigameBot(options?: RequestOptions): Promise<void> {
    return this.run("stopMinigameBot", {}, options);
  }

  /** Loads a settings `.ini` file into the bot, e.g. `C:/settings.ini`. */
  loadSettings(iniFilePath: string, options?: RequestOptions): Promise<void> {
    return this.run("loadSettings", { ini_file_path: iniFilePath }, options);
  }

  /**
   * Attacks an entity using the skills configured in the bot.
   * Pass `null` to cast the configured non-target skills / self buffs.
   */
  attack(target: Target | null, options?: RequestOptions): Promise<void> {
    return this.run("attack", toTargetParams(target), options);
  }
}
