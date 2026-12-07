import { Effect, Layer } from "effect";
import { GetPingUseCase, type PingResult } from "./ports/getPing";
import { PingBackend } from "./ports/pingBackend";

/** A backend that is down is an outcome the page shows, so it's logged as a warning. */
export const getPingLive = Layer.effect(
  GetPingUseCase,
  Effect.gen(function* () {
    const backend = yield* PingBackend;
    return GetPingUseCase.of({
      execute: backend.ping.pipe(
        Effect.map(({ version }): PingResult => ({ _tag: "Reachable", version })),
        Effect.catchTag("BackendUnavailable", (error) =>
          Effect.logWarning("the backend can't be reached", error).pipe(
            Effect.as<PingResult>({ _tag: "Unreachable" }),
          ),
        ),
      ),
    });
  }),
);
