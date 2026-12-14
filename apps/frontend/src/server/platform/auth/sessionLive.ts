import { Effect, Layer, Option, Schema } from "effect";
import { AuthUnavailable, Session, SignedInUser } from "~/server/kernel/session";
import { Auth } from "./authLive";

/** The kernel's `Session` port on BetterAuth: looks up the session cookie in the `session` table. */
export const sessionLive = Layer.effect(
  Session,
  Effect.gen(function* () {
    const auth = yield* Auth;
    return Session.of({
      current: (headers) =>
        Effect.tryPromise({
          try: () => auth.api.getSession({ headers }),
          // Drops the cause, which may quote the session token; see AuthUnavailable.
          catch: () => new AuthUnavailable(),
        }).pipe(
          Effect.flatMap((found) =>
            found === null
              ? Effect.succeedNone
              : Schema.decodeUnknownEffect(SignedInUser)({
                  userId: found.user.id,
                  name: found.user.name,
                  email: found.user.email,
                }).pipe(Effect.map(Option.some)),
          ),
          // BetterAuth's user type guarantees the fields, so a user that doesn't decode is a bug.
          Effect.catchTag("SchemaError", Effect.die),
        ),
    });
  }),
);
