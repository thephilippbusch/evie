# Testing with layers

Tests use `bun test` next to the source, as the `typescript-conventions` skill says. A test runs the effect with `Effect.runPromise` and provides the layers it needs: the live layer of the service under test, with test layers for its settings and the services it depends on. Never `mock.module` a service.

## An adapter

Provide its live layer, and settings through a `ConfigProvider`:

```ts
// src/server/invites/adapters/config/inviteLinksFromConfig.test.ts
import { describe, expect, test } from "bun:test";
import { ConfigProvider, Effect } from "effect";
import { InviteLinks } from "~/server/invites/application/ports/inviteLinks";
import { inviteLinksFromConfig } from "./inviteLinksFromConfig";

const config = ConfigProvider.layer(ConfigProvider.fromUnknown({ APP_URL: "https://evie.test" }));

const run = <A, E>(effect: Effect.Effect<A, E, InviteLinks>) =>
  Effect.runPromise(effect.pipe(Effect.provide(inviteLinksFromConfig), Effect.provide(config)));

describe("inviteLinksFromConfig", () => {
  test("links to the invite page of the event", async () => {
    const eventId = "0190f5a4-7b1c-7cc2-9d2e-3f1a2b3c4d5e";

    const link = await run(InviteLinks.useSync((links) => links.linkFor(eventId)));

    expect(link.href).toBe(`https://evie.test/invites/${eventId}`);
  });
});
```

- `ConfigProvider.layer` replaces the environment for the whole run, so the live layer reads its `Config` from the object.
- `use` runs an effect with the service, `useSync` a plain function; inside `Effect.gen`, `yield* InviteLinks` does the same.
- `Effect.flip` swaps the error and success channels, so a test can assert on the failure.
- Assert on `_tag` and fields, not on messages.

An adapter to the backend is tested against an in-memory backend instead; the `grpc-e2e` skill shows how.

## A use case

Test a use case through its inbound port, with a test layer for each driven port. `Layer.succeed` with the port's `of` builds it from plain values:

```ts
// src/server/invites/application/shareInvite.test.ts
import { describe, expect, test } from "bun:test";
import { Effect, Layer } from "effect";
import { InviteLinks } from "./ports/inviteLinks";
import { ShareInviteUseCase } from "./ports/shareInvite";
import { shareInviteLive } from "./shareInvite";

const inviteLinksTest = Layer.succeed(
  InviteLinks,
  InviteLinks.of({ linkFor: (eventId) => new URL(`https://evie.test/invites/${eventId}`) }),
);

const run = <A, E>(effect: Effect.Effect<A, E, ShareInviteUseCase>) =>
  Effect.runPromise(effect.pipe(Effect.provide(shareInviteLive.pipe(Layer.provide(inviteLinksTest)))));

describe("shareInvite", () => {
  test("shares the invite link of the event", async () => {
    const result = await run(ShareInviteUseCase.use((useCase) => useCase.execute({ eventId: "event-1" })));

    expect(result).toEqual({ _tag: "Shareable", link: "https://evie.test/invites/event-1" });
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

Don't test server functions or API routes through SolidStart: bun can't load a server function file, because `@solidjs/router` throws outside the browser. Test what they run instead, with a stub inbound port, so no use case or backend runs:

- The handler in `adapters/functions/<name>Handler.ts`: one test per outcome, one for input that doesn't decode, and one that an unhandled failure still fails.
- The API effect in `adapters/http/<name>Api.ts`: one test per status code, asserting on `response.status` and `await response.json()`.

```ts
const shareInviteStub = Layer.succeed(
  ShareInviteUseCase,
  ShareInviteUseCase.of({ execute: () => Effect.succeed({ _tag: "Shareable", link: "https://evie.test/i" }) }),
);
```

The ping scaffold tests the same way: `system/application/getPing.test.ts` with a test `PingBackend`, and `system/adapters/http/pingApi.test.ts` with a stub `GetPingUseCase`.

## Running

`moon run frontend:test`, or one test with `moon run frontend:test -- -t "rejects params"`. Use the `moon-run` skill.
