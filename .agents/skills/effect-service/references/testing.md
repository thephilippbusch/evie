# Testing with layers

Tests use `bun test` next to the source, as the `typescript-conventions` skill says. A test runs the effect with `Effect.runPromise` and provides the layers it needs: the live layer of the service under test, with test layers for its settings and the services it depends on. Never `mock.module` a service.

## The service under test

Provide its live layer, and settings through a `ConfigProvider`:

```ts
// src/server/services/invites/invites.test.ts
import { describe, expect, test } from "bun:test";
import { ConfigProvider, Effect } from "effect";
import { Invites, invitesLive } from "./invites";

const config = ConfigProvider.layer(ConfigProvider.fromUnknown({ APP_URL: "https://evie.test" }));

const run = <A, E>(effect: Effect.Effect<A, E, Invites>) =>
  Effect.runPromise(effect.pipe(Effect.provide(invitesLive), Effect.provide(config)));

describe("Invites", () => {
  test("links to the invite page of the event", async () => {
    const eventId = "0190f5a4-7b1c-7cc2-9d2e-3f1a2b3c4d5e";

    const link = await run(Invites.useSync((invites) => invites.linkFor(eventId)));

    expect(link.href).toBe(`https://evie.test/invites/${eventId}`);
  });

  test("rejects params without a valid event ID", async () => {
    const error = await run(Effect.flip(Invites.use((invites) => invites.parse({ eventId: "nope" }))));

    expect(error._tag).toBe("InvalidInvite");
  });
});
```

- `ConfigProvider.layer` replaces the environment for the whole run, so the live layer reads its `Config` from the object.
- `use` runs an effect with the service, `useSync` a plain function; inside `Effect.gen`, `yield* Invites` does the same.
- `Effect.flip` swaps the error and success channels, so a test can assert on the failure.
- Assert on `_tag` and fields, not on messages.

## A dependency

When the service under test needs another service, provide a test layer for that one. `Layer.succeed` with the service's `of` builds it from plain values:

```ts
// src/server/services/events/eventPage.test.ts
import { describe, expect, test } from "bun:test";
import { Effect, Layer } from "effect";
import { Invites } from "~/server/services/invites/invites";
import { EventPage, eventPageLive } from "./eventPage";

const invitesTest = Layer.succeed(
  Invites,
  Invites.of({
    linkFor: (eventId) => new URL(`https://evie.test/invites/${eventId}`),
    parse: () => Effect.die("not used in this test"),
  }),
);

const run = <A, E>(effect: Effect.Effect<A, E, EventPage>) =>
  Effect.runPromise(effect.pipe(Effect.provide(eventPageLive.pipe(Layer.provide(invitesTest)))));

describe("EventPage", () => {
  test("shares the invite link of the event", async () => {
    const link = await run(EventPage.useSync((page) => page.shareLink("event-1")));

    expect(link.href).toBe("https://evie.test/invites/event-1");
  });
});
```

Give the test layer only the behaviour the test needs; a method the test never calls can `Effect.die`.

## Time

Code that waits or reads the time uses Effect's `Clock`, `Effect.sleep` or `Effect.timeout`, never `Date.now()` or `setTimeout`. Tests then move the time with `TestClock` instead of waiting:

```ts
import { expect, test } from "bun:test";
import { Duration, Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";

test("gives up on the backend after 5 seconds", async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const fiber = yield* Effect.forkChild(Effect.never.pipe(Effect.timeoutOption(Duration.seconds(5))));
      yield* TestClock.adjust(Duration.seconds(5));
      return yield* Fiber.join(fiber);
    }).pipe(Effect.provide(TestClock.layer())),
  );

  expect(result._tag).toBe("None");
});
```

Fork the effect that waits, move the clock past its deadline, then join the fiber.

## Server functions and API routes

Don't test server functions or API routes through SolidStart: bun can't load a server function file, because `@solidjs/router` throws outside the browser. Test what they run instead:

- The view effect in `src/server/services/<feature>/<feature>View.ts`, with test layers: one test per variant, and one that an unhandled failure still fails.
- The API effect in `src/server/api/<feature>/<feature>Api.ts`: one test per status code, asserting on `response.status` and `await response.json()`.

The `grpc-e2e` skill's `references/ui.md` shows the ping example.

## Running

`moon run frontend:test`, or one test with `moon run frontend:test -- -t "rejects params"`. Use the `moon-run` skill.
