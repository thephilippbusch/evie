import { Effect, Layer, Option, Schema } from "effect";
import { AuthUnavailable, Session, SignedInUser } from "~/server/kernel/session";
import { Auth } from "./authLive";

/**
 * Names the errors in a failure's cause chain, such as `DrizzleQueryError > Error (ECONNREFUSED)`.
 * Messages stay out: Drizzle quotes the query's parameters in them, which hold the session token.
 */
const describeFailure = (failure: unknown): string => {
  const names: Array<string> = [];
  let current = failure;
  while (current instanceof Error && names.length < 5) {
    const code = "code" in current && typeof current.code === "string" ? ` (${current.code})` : "";
    names.push(`${current.name}${code}`);
    current = current.cause;
  }
  return names.join(" > ") || typeof failure;
};

/** The kernel's `Session` port on BetterAuth: looks up the session cookie in the `session` table. */
export const sessionLive = Layer.effect(
  Session,
  Effect.gen(function* () {
    const auth = yield* Auth;
    return Session.of({
      current: (headers) =>
        Effect.tryPromise({
          try: () => auth.api.getSession({ headers }),
          catch: describeFailure,
        }).pipe(
          Effect.tapError((failure) =>
            Effect.logError("BetterAuth couldn't read the session", failure),
          ),
          Effect.mapError(() => new AuthUnavailable()),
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
