import { describe, expect, test } from "bun:test";
import { Code, ConnectError } from "@connectrpc/connect";
import { Effect, Layer, Logger } from "effect";
import { BackendUnavailable } from "~/server/kernel/errors";
import { BackendError } from "~/server/platform/callBackend";
import { PingClient } from "~/server/services/ping/pingClient";
import { pingApi } from "./pingApi";

const backendDoing = (
  ping: Effect.Effect<{ readonly version: string }, BackendUnavailable | BackendError>,
) => Layer.succeed(PingClient, PingClient.of({ ping }));

// Keeps the expected warnings and errors out of the test output.
const silent = Logger.layer([]);

const respond = (backend: Layer.Layer<PingClient>) =>
  Effect.runPromise(pingApi.pipe(Effect.provide(backend), Effect.provide(silent)));

describe("pingApi", () => {
  test("answers 200 with the version of a reachable backend", async () => {
    const response = await respond(backendDoing(Effect.succeed({ version: "0.1.0" })));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ _tag: "Reachable", version: "0.1.0" });
  });

  test("answers 503 while the backend can't be reached", async () => {
    const unavailable = new BackendUnavailable({
      cause: new ConnectError("down", Code.Unavailable),
    });

    const response = await respond(backendDoing(Effect.fail(unavailable)));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ _tag: "Unreachable" });
  });

  test("answers 500 for any other backend failure", async () => {
    const failure = new BackendError({
      code: Code.Internal,
      cause: new ConnectError("boom", Code.Internal),
    });

    const response = await respond(backendDoing(Effect.fail(failure)));

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ _tag: "InternalError" });
  });
});
