import { describe, expect, test } from "bun:test";
import { Effect, Layer, Option } from "effect";
import { AuthUnavailable, Session, type SignedInUser, UserId } from "~/server/kernel/session";
import { getCurrentUserHandler } from "./getCurrentUserHandler";

const ADA: SignedInUser = {
  userId: UserId.make("user-1"),
  name: "Ada Lovelace",
  email: "ada@evie.test",
};

const sessionReturning = (current: Effect.Effect<Option.Option<SignedInUser>, AuthUnavailable>) =>
  Layer.succeed(Session, Session.of({ current: () => current }));

const handle = (session: Layer.Layer<Session>, headers = new Headers()) =>
  Effect.runPromise(getCurrentUserHandler(headers).pipe(Effect.provide(session)));

describe("getCurrentUserHandler", () => {
  test("returns SignedIn with the user behind the session", async () => {
    const response = await handle(sessionReturning(Effect.succeed(Option.some(ADA))));

    expect(response).toEqual({ _tag: "SignedIn", user: ADA });
  });

  test("returns SignedOut without a session", async () => {
    const response = await handle(sessionReturning(Effect.succeedNone));

    expect(response).toEqual({ _tag: "SignedOut" });
  });

  test("returns SignedOut while the session store can't be reached", async () => {
    const response = await handle(sessionReturning(Effect.fail(new AuthUnavailable())));

    expect(response).toEqual({ _tag: "SignedOut" });
  });

  test("reads the session from the request's headers", async () => {
    const seen: Array<string | null> = [];
    const session = Layer.succeed(
      Session,
      Session.of({
        current: (headers) => {
          seen.push(headers.get("cookie"));
          return Effect.succeedNone;
        },
      }),
    );

    await handle(session, new Headers({ cookie: "better-auth.session_token=abc.sig" }));

    expect(seen).toEqual(["better-auth.session_token=abc.sig"]);
  });
});
