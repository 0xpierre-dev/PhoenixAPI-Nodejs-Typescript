import type { RequestOptions } from "../connection.ts";
import type { EntityType, Target } from "../entities.ts";
import type { MethodName, MethodParams, MethodResult, ServiceName } from "../schema.ts";

/** What a service needs from the client: a typed request function. */
export interface Requester {
  request<S extends ServiceName, M extends MethodName<S>>(
    service: S,
    method: M,
    params: MethodParams<S, M>,
    options?: RequestOptions,
  ): Promise<MethodResult<S, M>>;
}

/** Base class of the service wrappers: binds a service name to the client. */
export abstract class Service<S extends ServiceName> {
  /** Name of the service on the bot side, e.g. `SceneManagerService`. */
  readonly serviceName: S;
  readonly #requester: Requester;

  protected constructor(requester: Requester, serviceName: S) {
    this.#requester = requester;
    this.serviceName = serviceName;
  }

  /** Calls a method of this service and returns its raw `result`. */
  protected call<M extends MethodName<S>>(
    method: M,
    params: MethodParams<S, M>,
    options?: RequestOptions,
  ): Promise<MethodResult<S, M>> {
    return this.#requester.request(this.serviceName, method, params, options);
  }

  /** Calls a method that only performs an action (its result is `{}`). */
  protected async run<M extends MethodName<S>>(
    method: M,
    params: MethodParams<S, M>,
    options?: RequestOptions,
  ): Promise<void> {
    await this.call(method, params, options);
  }
}

/** Converts a target (or `null` for "no target") into the `entity_type` / `entity_id` pair. */
export function toTargetParams(target: Target | null): {
  entity_type: EntityType | 0;
  entity_id: number;
} {
  return target === null
    ? { entity_type: 0, entity_id: 0 }
    : { entity_type: target.entity_type, entity_id: target.id };
}
