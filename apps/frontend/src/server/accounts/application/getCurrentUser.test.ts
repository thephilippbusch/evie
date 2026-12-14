import { describe, expect, test } from "bun:test";
import { Effect, Layer, Logger, Option } from "effect";
import { AuthUnavailable, Session, type SignedInUser, UserId } from "~/server/kernel/session";
import { getCurrentUserLive } from "./getCurrentUser";
import { GetCurrentUserUseCase } from "./ports/getCurrentUser";

const ADA: SignedInUser = {
  userId: UserId.make("user-1"),
  name: "Ada Lovelace",
  email: "ada@evie.test",
};

const withSession = (session: typeof Session.Service) =>
  getCurrentUserLive.pipe(Layer.provide(Layer.succeed(Session, Session.of(session))));

const sessionReturning = (current: Effect.Effect<Option.Option<SignedInUser>, AuthUnavailable>) =>
  withSession({ current: () => current });

// Keeps the expected warning out of the test output.
const silent = Logger.layer([]);

const execute = (layer: Layer.Layer<GetCurrentUserUseCase>, headers = new Headers()) =>
  Effect.runPromise(
    GetCurrentUserUseCase.use((useCase) => useCase.execute(headers)).pipe(
      Effect.provide(layer),
      Effect.provide(silent),
    ),
  );

describe("getCurrentUser", () => {
  test("returns SignedIn with the user behind the session", async () => {
    const result = await execute(sessionReturning(Effect.succeed(Option.some(ADA))));

    expect(result).toEqual({
      _tag: "SignedIn",
      user: { userId: "user-1", name: "Ada Lovelace", email: "ada@evie.test" },
    });
  });

  test("returns SignedOut without a session", async () => {
    const result = await execute(sessionReturning(Effect.succeedNone));

    expect(result).toEqual({ _tag: "SignedOut" });
  });

  test("returns SignedOut while the session store can't be reached", async () => {
    const result = await execute(sessionReturning(Effect.fail(new AuthUnavailable())));

    expect(result).toEqual({ _tag: "SignedOut" });
  });

  test("reads the session from the request's headers", async () => {
    const seen: Array<string | null> = [];
    const layer = withSession({
      current: (headers) => {
        seen.push(headers.get("cookie"));
        return Effect.succeedNone;
      },
    });

    await execute(layer, new Headers({ cookie: "better-auth.session_token=abc.sig" }));

    expect(seen).toEqual(["better-auth.session_token=abc.sig"]);
  });
});
