import { Config, Context, Effect, Layer, Redacted, Schema } from "effect";
import { AuthDatabase } from "./authDatabase";
import * as authSchema from "./authSchema";
import { makeAuth } from "./betterAuth";

/** evie's BetterAuth instance: the `/api/auth/*` handler and the server-side API. */
export class Auth extends Context.Service<Auth, ReturnType<typeof makeAuth>>()("Auth") {}

// A short secret makes session tokens guessable; BetterAuth itself only warns.
const AuthSecret = Schema.RedactedFromValue(Schema.String.check(Schema.isMinLength(32)));

export const authLive = Layer.effect(
  Auth,
  Effect.gen(function* () {
    const db = yield* AuthDatabase;
    const secret = yield* Config.schema(AuthSecret, "BETTER_AUTH_SECRET");
    const baseURL = yield* Config.String("BETTER_AUTH_URL");
    return makeAuth({ db, schema: authSchema, secret: Redacted.value(secret), baseURL });
  }),
);
