/** Base class of every error thrown by this library. */
export class PhoenixError extends Error {
  override name = "PhoenixError";
}

/** The TCP connection to the bot could not be opened, or was lost. */
export class PhoenixConnectionError extends PhoenixError {
  override name = "PhoenixConnectionError";
}

/** A request (or the initial connection) did not complete in time. */
export class PhoenixTimeoutError extends PhoenixError {
  override name = "PhoenixTimeoutError";
}

/** The bot sent something that does not follow the protocol (invalid JSON, oversized frame, ...). */
export class PhoenixProtocolError extends PhoenixError {
  override name = "PhoenixProtocolError";
}

/** The bot answered `{"status": "error"}`, e.g. an entity, item or skill was not found. */
export class PhoenixApiError extends PhoenixError {
  override name = "PhoenixApiError";
  /** Service the failed request was sent to, e.g. `SceneManagerService`. */
  readonly service: string;
  /** Method the failed request called, e.g. `findMonster`. */
  readonly method: string;

  constructor(message: string, service: string, method: string) {
    super(message);
    this.service = service;
    this.method = method;
  }
}
