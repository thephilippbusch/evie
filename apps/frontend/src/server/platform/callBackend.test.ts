import { describe, expect, test } from "bun:test";
import { type CallOptions, Code } from "@connectrpc/connect";
import { Effect, Fiber, Layer } from "effect";
import { AuthUnavailable, UserId } from "~/server/kernel/session";
import { BackendToken } from "./backendToken";
import { callBackend, callBackendAs } from "./callBackend";

/** Signs `token-for-<userId>`, so tests see which user the call is for. */
const backendTokenStub = Layer.succeed(
  BackendToken,
  BackendToken.of({ forUser: (userId) => Effect.succeed(`token-for-${userId}`) }),
);

const ADA = UserId.make("user-1");

describe("callBackendAs", () => {
  test("sends the user's token as a bearer token", async () => {
    const calls: Array<CallOptions> = [];

    await Effect.runPromise(
      callBackendAs(ADA, (options) => {
        calls.push(options);
        return Promise.resolve("answer");
      }).pipe(Effect.provide(backendTokenStub)),
    );

    expect(calls.map((options) => new Headers(options.headers).get("authorization"))).toEqual([
      "Bearer token-for-user-1",
    ]);
    expect(calls.map((options) => options.timeoutMs)).toEqual([5000]);
  });

  test("fails with AuthUnavailable and calls nothing when no token can be signed", async () => {
    const calls: Array<CallOptions> = [];
    const failingTokens = Layer.succeed(
      BackendToken,
      BackendToken.of({ forUser: () => Effect.fail(new AuthUnavailable()) }),
    );

    const error = await Effect.runPromise(
      Effect.flip(
        callBackendAs(ADA, (options) => {
          calls.push(options);
          return Promise.resolve("answer");
        }),
      ).pipe(Effect.provide(failingTokens)),
    );

    expect(error._tag).toBe("AuthUnavailable");
    expect(calls).toEqual([]);
  });
});

describe("callBackend", () => {
  test("sends no authorization header", async () => {
    const calls: Array<CallOptions> = [];

    await Effect.runPromise(
      callBackend((options) => {
        calls.push(options);
        return Promise.resolve("answer");
      }),
    );

    expect(calls.map((options) => new Headers(options.headers).has("authorization"))).toEqual([
      false,
    ]);
  });

  test("gives the call a 5 second deadline", async () => {
    const calls: Array<CallOptions> = [];

    await Effect.runPromise(
      callBackend((options) => {
        calls.push(options);
        return Promise.resolve("answer");
      }),
    );

    expect(calls.map((options) => options.timeoutMs)).toEqual([5000]);
  });

  test("cancels the call when the effect is interrupted", async () => {
    const signals: Array<AbortSignal> = [];

    await Effect.runPromise(
      Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(
          callBackend((options) => {
            if (options.signal) signals.push(options.signal);
            return new Promise<never>(() => {});
          }),
        );
        yield* Effect.yieldNow;
        yield* Fiber.interrupt(fiber);
      }),
    );

    expect(signals.map((signal) => signal.aborted)).toEqual([true]);
  });

  test("fails with BackendError and code Unknown when the call rejects with a plain error", async () => {
    const error = await Effect.runPromise(
      Effect.flip(callBackend(() => Promise.reject(new Error("socket hang up")))),
    );

    expect(error).toMatchObject({ _tag: "BackendError", code: Code.Unknown });
  });
});
