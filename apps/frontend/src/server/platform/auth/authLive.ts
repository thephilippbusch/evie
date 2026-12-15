import { Config, Context, Effect, Layer, Redacted, Schema } from "effect";
import type { Mailer } from "~/server/kernel/mailer";
import { AuthDatabase } from "./authDatabase";
import * as authSchema from "./authSchema";
import { makeAuth } from "./betterAuth";
import { sendVerificationEmail } from "./verificationEmail";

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
    // BetterAuth takes a Promise callback, so the email effect runs with the services this layer
    // was built with, the logger included.
    const context = yield* Effect.context<Mailer>();
    return makeAuth({
      db,
      schema: authSchema,
      secret: Redacted.value(secret),
      baseURL,
      sendVerificationEmail: (data, request) =>
        Effect.runPromiseWith(context)(sendVerificationEmail(data, request)),
    });
  }),
);
