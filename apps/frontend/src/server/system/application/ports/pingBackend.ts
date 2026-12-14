import { Context, type Effect } from "effect";
import type { BackendUnavailable } from "~/server/kernel/errors";

/** Asks the backend for its version. */
export class PingBackend extends Context.Service<
  PingBackend,
  { readonly ping: Effect.Effect<{ readonly version: string }, BackendUnavailable> }
>()("system/PingBackend") {}
