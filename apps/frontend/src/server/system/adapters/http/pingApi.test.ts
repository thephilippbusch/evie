import { describe, expect, test } from "bun:test";
import { Effect, Layer, Logger } from "effect";
import { GetPingUseCase, type PingResult } from "~/server/system/application/ports/getPing";
import { pingApi } from "./pingApi";

const useCaseDoing = (execute: Effect.Effect<PingResult>) =>
  Layer.succeed(GetPingUseCase, GetPingUseCase.of({ execute }));

// Keeps the expected error log out of the test output.
const silent = Logger.layer([]);

const respond = (useCase: Layer.Layer<GetPingUseCase>) =>
  Effect.runPromise(pingApi.pipe(Effect.provide(useCase), Effect.provide(silent)));

describe("pingApi", () => {
  test("answers 200 with the version of a reachable backend", async () => {
    const response = await respond(
      useCaseDoing(Effect.succeed({ _tag: "Reachable", version: "0.1.0" })),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ _tag: "Reachable", version: "0.1.0" });
  });

  test("answers 503 while the backend can't be reached", async () => {
    const response = await respond(useCaseDoing(Effect.succeed({ _tag: "Unreachable" })));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ _tag: "Unreachable" });
  });

  test("answers 500 when the use case dies", async () => {
    const response = await respond(useCaseDoing(Effect.die("an unexpected status")));

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ _tag: "InternalError" });
  });
});
