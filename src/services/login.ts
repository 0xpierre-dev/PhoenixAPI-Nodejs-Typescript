import type { RequestOptions } from "../connection.ts";
import type { CharacterSlot } from "../entities.ts";
import { Service, type Requester } from "./service.ts";

/** Logout, server / channel / character selection and relog. All indexes are 0-based. */
export class LoginService extends Service<"LoginService"> {
  constructor(requester: Requester) {
    super(requester, "LoginService");
  }

  /** Logs out from the world server back to the server selection screen. */
  logout(options?: RequestOptions): Promise<void> {
    return this.run("logout", {}, options);
  }

  async isServerSelectionVisible(options?: RequestOptions): Promise<boolean> {
    return (await this.call("isServerSelectionVisible", {}, options)).visible;
  }

  async isCharacterSelectionVisible(options?: RequestOptions): Promise<boolean> {
    return (await this.call("isCharacterSelectionVisible", {}, options)).visible;
  }

  async getCharacterSlots(options?: RequestOptions): Promise<CharacterSlot[]> {
    return (await this.call("getCharacterSlots", {}, options)).character_slots;
  }

  selectLanguage(langIndex: number, options?: RequestOptions): Promise<void> {
    return this.run("selectLanguage", { lang_index: langIndex }, options);
  }

  selectServer(serverIndex: number, options?: RequestOptions): Promise<void> {
    return this.run("selectServer", { server_index: serverIndex }, options);
  }

  selectChannel(channelIndex: number, options?: RequestOptions): Promise<void> {
    return this.run("selectChannel", { channel_index: channelIndex }, options);
  }

  /** Selects a character and enters the game. */
  selectCharacter(characterIndex: number, options?: RequestOptions): Promise<void> {
    return this.run("selectCharacter", { character_index: characterIndex }, options);
  }

  /**
   * Logs out, then selects the server, the channel and the character, and only
   * resolves once everything is done. If the channel is full the bot keeps
   * retrying forever, so this call has **no timeout by default** (pass
   * `{ timeout }` or `{ signal }` to bound it).
   *
   * @param characterIndex `-1` (default) stays on the character selection screen.
   */
  relog(
    serverIndex: number,
    channelIndex: number,
    characterIndex = -1,
    options: RequestOptions = {},
  ): Promise<void> {
    return this.run(
      "relog",
      { server_index: serverIndex, channel_index: channelIndex, character_index: characterIndex },
      { timeout: 0, ...options },
    );
  }
}
