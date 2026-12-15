import { Effect, Layer, Option } from "effect";
import { Session } from "~/server/kernel/session";
import { type CurrentUser, GetCurrentUserUseCase } from "./ports/getCurrentUser";

const SIGNED_OUT: CurrentUser = { _tag: "SignedOut" };

/**
 * A session store that can't be reached counts as signed out, so pages still render and nothing
 * trusts an unchecked cookie. It's logged as a warning; `Session` has logged the cause.
 */
export const getCurrentUserLive = Layer.effect(
  GetCurrentUserUseCase,
  Effect.gen(function* () {
    const session = yield* Session;
    return GetCurrentUserUseCase.of({
      execute: (headers) =>
        session.current(headers).pipe(
          Effect.map(
            Option.match({
              onNone: () => SIGNED_OUT,
              onSome: ({ userId, name, email }): CurrentUser => ({
                _tag: "SignedIn",
                user: { userId, name, email },
              }),
            }),
          ),
          Effect.catchTag("AuthUnavailable", () =>
            Effect.logWarning(
              "the session store can't be reached; treating the reader as signed out",
            ).pipe(Effect.as(SIGNED_OUT)),
          ),
        ),
    });
  }),
);
