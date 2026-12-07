import { Context, type Effect } from "effect";

/** What the page shows about the backend. */
export type PingResult =
  | { readonly _tag: "Reachable"; readonly version: string }
  | { readonly _tag: "Unreachable" };

/** Checks that the backend answers. */
export class GetPingUseCase extends Context.Service<
  GetPingUseCase,
  { readonly execute: Effect.Effect<PingResult> }
>()("system/GetPingUseCase") {}
