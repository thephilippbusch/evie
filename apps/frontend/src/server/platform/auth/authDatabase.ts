import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { Config, Context, Effect, Layer, Redacted } from "effect";
import postgres from "postgres";

/** The connection pool to the `auth` schema, as `evie_auth`. Only BetterAuth uses it. */
export class AuthDatabase extends Context.Service<AuthDatabase, PostgresJsDatabase>()(
  "AuthDatabase",
) {}

// The pool opens connections on the first query, and closes them when the runtime shuts down.
export const authDatabaseLive = Layer.effect(
  AuthDatabase,
  Effect.gen(function* () {
    const url = yield* Config.Redacted("AUTH_DATABASE_URL");
    const client = yield* Effect.acquireRelease(
      Effect.sync(() => postgres(Redacted.value(url), { onnotice: () => {} })),
      (client) => Effect.promise(() => client.end()),
    );
    return drizzle(client);
  }),
);
