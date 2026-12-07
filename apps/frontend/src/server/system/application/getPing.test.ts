import { describe, expect, test } from "bun:test";
import { Cause, Effect, Exit, Layer, Logger } from "effect";
import { BackendUnavailable } from "~/server/kernel/errors";
import { getPingLive } from "./getPing";
import { GetPingUseCase } from "./ports/getPing";
import { PingBackend } from "./ports/pingBackend";

const backendDoing = (ping: typeof PingBackend.Service.ping) =>
  getPingLive.pipe(Layer.provide(Layer.succeed(PingBackend, PingBackend.of({ ping }))));

const recordLevels = (levels: Array<string>) =>
  Logger.layer([
    Logger.make(({ logLevel }) => {
      levels.push(logLevel);
    }),
  ]);

const execute = GetPingUseCase.use((useCase) => useCase.execute);

describe("getPing", () => {
  test("returns the version of a reachable backend", async () => {
    const layer = backendDoing(Effect.succeed({ version: "0.1.0" }));

    const result = await Effect.runPromise(execute.pipe(Effect.provide(layer)));

    expect(result).toEqual({ _tag: "Reachable", version: "0.1.0" });
  });

  test("returns Unreachable and logs a warning while the backend can't be reached", async () => {
    const layer = backendDoing(Effect.fail(new BackendUnavailable({ cause: "down" })));
    const levels: Array<string> = [];

    const result = await Effect.runPromise(
      execute.pipe(Effect.provide(layer), Effect.provide(recordLevels(levels))),
    );

    expect(result).toEqual({ _tag: "Unreachable" });
    expect(levels).toEqual(["Warn"]);
  });

  test("still fails when the adapter dies", async () => {
    const layer = backendDoing(Effect.die("an unexpected status"));

    const exit = await Effect.runPromiseExit(execute.pipe(Effect.provide(layer)));

    expect(Exit.isFailure(exit) && Cause.hasDies(exit.cause)).toBe(true);
  });
});
