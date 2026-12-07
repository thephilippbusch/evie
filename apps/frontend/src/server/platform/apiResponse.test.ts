import { describe, expect, test } from "bun:test";
import { Data, Effect, Logger } from "effect";
import { apiResponse } from "./apiResponse";

class Boom extends Data.TaggedError("Boom")<{ readonly secret: string }> {}

const recordLevels = (levels: Array<string>) =>
  Logger.layer([
    Logger.make(({ logLevel }) => {
      levels.push(logLevel);
    }),
  ]);

const respond = <A, E>(effect: Effect.Effect<A, E>, levels: Array<string> = []) =>
  Effect.runPromise(apiResponse(effect, () => 201).pipe(Effect.provide(recordLevels(levels))));

describe("apiResponse", () => {
  test("answers with the value as JSON and the status it picks", async () => {
    const response = await respond(Effect.succeed({ _tag: "Created", id: "1" }));

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ _tag: "Created", id: "1" });
  });

  test("answers 500 with a generic body and logs an error when the effect fails", async () => {
    const levels: Array<string> = [];

    const response = await respond(Effect.fail(new Boom({ secret: "token" })), levels);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ _tag: "InternalError" });
    expect(levels).toEqual(["Error"]);
  });

  test("answers 500 with a generic body when the effect dies", async () => {
    const response = await respond(Effect.die("a broken invariant"));

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ _tag: "InternalError" });
  });
});
