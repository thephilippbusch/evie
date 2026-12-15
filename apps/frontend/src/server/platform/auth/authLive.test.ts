import { describe, expect, test } from "bun:test";
import { ConfigProvider, Effect, Layer } from "effect";
import { Mailer } from "~/server/kernel/mailer";
import { authDatabaseLive } from "./authDatabase";
import { Auth, authLive } from "./authLive";

const VALID = {
  // The pool connects on the first query, so these tests need no database.
  AUTH_DATABASE_URL: "postgres://evie_auth:evie_auth@127.0.0.1:1/evie",
  BETTER_AUTH_SECRET: "test-only-secret-with-at-least-32-characters",
  BETTER_AUTH_URL: "http://127.0.0.1:3000",
};

// These tests send no email.
const unusedMailer = Layer.succeed(Mailer, Mailer.of({ send: () => Effect.die("unused") }));

const buildWith = (env: Record<string, string>) =>
  Effect.scoped(
    Layer.build(
      authLive.pipe(
        Layer.provide(authDatabaseLive),
        Layer.provide(unusedMailer),
        Layer.provide(ConfigProvider.layer(ConfigProvider.fromUnknown(env))),
      ),
    ),
  );

describe("authLive", () => {
  test("builds the BetterAuth instance from the settings", async () => {
    const context = await Effect.runPromise(buildWith(VALID));

    const handler = await Effect.runPromise(
      Auth.useSync((auth) => auth.handler).pipe(Effect.provide(context)),
    );

    expect(typeof handler).toBe("function");
  });

  test("fails with a ConfigError when the secret is shorter than 32 characters", async () => {
    const error = await Effect.runPromise(
      Effect.flip(buildWith({ ...VALID, BETTER_AUTH_SECRET: "too-short" })),
    );

    expect(error._tag).toBe("ConfigError");
    expect(String(error)).not.toContain("too-short");
  });

  test("fails with a ConfigError without BETTER_AUTH_URL", async () => {
    const { BETTER_AUTH_URL: _, ...withoutUrl } = VALID;

    const error = await Effect.runPromise(Effect.flip(buildWith(withoutUrl)));

    expect(error._tag).toBe("ConfigError");
  });
});
