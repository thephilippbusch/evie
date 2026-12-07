# The BFF in Effect

The layers of `docs/architecture/README.md`, applied to `apps/frontend/src/server/`. Follow the `effect-service` skill for Effect style and the `typescript-conventions` skill for files and names. The example is one use case, "create a draft event", in a BFF `events` context.

## Folders

```text
src/server/
├── kernel/                       # BackendUnavailable, IDs, Actor
├── platform/                     # backendTransport.ts, callBackend.ts, apiResponse.ts, auth
├── runtime.ts                    # the composition root
└── events/
    ├── domain/                   # orchestration entities and rules, when the context has any
    ├── application/
    │   ├── ports/
    │   │   ├── createEvent.ts        # inbound: CreateEventUseCase, its command and result
    │   │   └── eventsBackend.ts      # driven: EventsBackend and its errors
    │   ├── createEvent.ts            # createEventLive, the use case's Layer
    │   └── createEvent.test.ts
    └── adapters/
        ├── backend/eventsBackendGrpc.ts   # driven: the Connect client
        ├── functions/createEvent.ts       # driving: the server function
        ├── functions/createEventHandler.ts  # the effect it runs, so bun can test it
        └── http/createEventApi.ts         # driving: the effect POST /api/v1/events runs
```

| Folder                                   | May import                                                                                                                                                                                                     |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kernel/`                                | `effect`                                                                                                                                                                                                       |
| `<context>/domain/`                      | its own `domain/`, `kernel/`, `effect`                                                                                                                                                                         |
| `<context>/application/`                 | its own `domain/` and `application/`, `kernel/`, `effect`                                                                                                                                                      |
| `<context>/adapters/`                    | its own context, `kernel/`, `platform/`, `runtime.ts`, any package                                                                                                                                             |
| `platform/`                              | `platform/`, `kernel/`, any package; never a context                                                                                                                                                           |
| `runtime.ts`                             | anything                                                                                                                                                                                                       |
| UI (`src/routes/`, `src/components/`, …) | routes and stores: server functions in `adapters/functions/`; API routes also `adapters/http/` and `runtime.ts`; everyone: types only (`import type`) from `application/`, `kernel/` and `adapters/functions/` |

`moon run frontend:lint` checks this table with the Biome plugins in `biome/plugins/`. They read the text of each import, which is why imports never use `../`. They can't tell a type import from a value import, so review checks the type-only rows. Contexts never import each other. Each BFF context has an override in the root `biome.json`, which you add along with the context:

```json
{
  "includes": ["apps/frontend/src/server/<context>/**"],
  "linter": {
    "rules": {
      "style": {
        "noRestrictedImports": {
          "level": "error",
          "options": {
            "patterns": [{
              "group": [
                "~/server/*/**",
                "!~/server/<context>/**",
                "!~/server/kernel/**",
                "!~/server/platform/**"
              ],
              "message": "Contexts talk only through ports; see docs/architecture/README.md."
            }]
          }
        }
      }
    }
  }
}
```

## Inbound port

A `Context.Service` named `<UseCase>UseCase`, with one `execute` method. Its file also holds the command as a `Schema`, so driving adapters decode their input with it, and the result as a `_tag` union with one variant per outcome a client shows.

```ts
// src/server/events/application/ports/createEvent.ts
import { Context, type Effect, Schema } from "effect";
import type { BackendUnavailable } from "~/server/kernel/errors";

export const CreateEventCommand = Schema.Struct({
  title: Schema.Trim.check(Schema.isNonEmpty(), Schema.isMaxLength(120)),
});
export type CreateEventCommand = typeof CreateEventCommand.Type;

export type CreateEventResult =
  | { readonly _tag: "Created"; readonly eventId: string }
  | { readonly _tag: "TitleTaken" };

/** Creates a draft event for the signed-in user. */
export class CreateEventUseCase extends Context.Service<
  CreateEventUseCase,
  {
    readonly execute: (command: CreateEventCommand) => Effect.Effect<CreateEventResult, BackendUnavailable>;
  }
>()("events/CreateEventUseCase") {}
```

## Driven port

Named for what the use case needs, in its words. Its types are the BFF's own, never protobuf messages; its errors name no technology. Shared port errors, such as `BackendUnavailable`, live in `kernel/errors.ts`.

```ts
// src/server/events/application/ports/eventsBackend.ts
import { Context, Data, type Effect } from "effect";
import type { BackendUnavailable } from "~/server/kernel/errors";

/** Another event of the organizer already has the title. */
export class EventTitleTaken extends Data.TaggedError("EventTitleTaken")<{}> {}

/** The backend's events service, as the events context needs it. */
export class EventsBackend extends Context.Service<
  EventsBackend,
  {
    readonly createDraft: (title: string) => Effect.Effect<{ readonly eventId: string }, EventTitleTaken | BackendUnavailable>;
  }
>()("events/EventsBackend") {}
```

## Use case

A `Layer` that builds the inbound port from the driven ports. It handles the failures that are outcomes and returns the result; what's left, such as `BackendUnavailable`, passes on.

```ts
// src/server/events/application/createEvent.ts
import { Effect, Layer } from "effect";
import { CreateEventUseCase } from "./ports/createEvent";
import { EventsBackend } from "./ports/eventsBackend";

export const createEventLive = Layer.effect(
  CreateEventUseCase,
  Effect.gen(function* () {
    const backend = yield* EventsBackend;
    return CreateEventUseCase.of({
      execute: (command) =>
        backend.createDraft(command.title).pipe(
          Effect.map(({ eventId }) => ({ _tag: "Created", eventId }) as const),
          Effect.catchTag("EventTitleTaken", () => Effect.succeed({ _tag: "TitleTaken" } as const)),
        ),
    });
  }),
);
```

`./ports/…` stays inside `application/`, so the `typescript-conventions` rule against `../` holds.

Test it through the port, with a test layer for each driven port:

```ts
// src/server/events/application/createEvent.test.ts
import { describe, expect, test } from "bun:test";
import { Effect, Layer } from "effect";
import { createEventLive } from "./createEvent";
import { CreateEventUseCase } from "./ports/createEvent";
import { EventsBackend, EventTitleTaken } from "./ports/eventsBackend";

const withBackend = (backend: typeof EventsBackend.Service) =>
  createEventLive.pipe(Layer.provide(Layer.succeed(EventsBackend, EventsBackend.of(backend))));

const execute = (title: string) => CreateEventUseCase.use((useCase) => useCase.execute({ title }));

describe("createEvent", () => {
  test("returns TitleTaken when the backend rejects the title", async () => {
    const layer = withBackend({ createDraft: () => Effect.fail(new EventTitleTaken()) });

    const result = await Effect.runPromise(execute("Summer party").pipe(Effect.provide(layer)));

    expect(result._tag).toBe("TitleTaken");
  });
});
```

## Driven adapter: the backend

A `Layer` for the driven port, on Connect. It maps the port's input to the request, decodes the response with `Schema` into the port's type, and maps status codes to port errors. The `grpc-e2e` skill covers the Connect details and the test with `createRouterTransport`.

```ts
// src/server/events/adapters/backend/eventsBackendGrpc.ts
import { Code, createClient } from "@connectrpc/connect";
import { EventService } from "@evie/proto/evie/events/v1/events_pb";
import { Effect, Layer, Schema } from "effect";
import { EventsBackend, EventTitleTaken } from "~/server/events/application/ports/eventsBackend";
import { BackendTransport } from "~/server/platform/backendTransport";
import { callBackend } from "~/server/platform/callBackend";

const Created = Schema.Struct({ eventId: Schema.String.check(Schema.isUUID()) });

export const eventsBackendGrpc = Layer.effect(
  EventsBackend,
  Effect.gen(function* () {
    const client = createClient(EventService, yield* BackendTransport);
    return EventsBackend.of({
      createDraft: (title) =>
        callBackend((options) => client.createEvent({ title }, options)).pipe(
          Effect.catchTag("BackendError", (error) =>
            error.code === Code.AlreadyExists ? Effect.fail(new EventTitleTaken()) : Effect.die(error),
          ),
          Effect.flatMap(Schema.decodeUnknownEffect(Created)),
          // Both sides share the definitions, so a response that doesn't decode is a bug.
          Effect.catchTag("SchemaError", Effect.die),
        ),
    });
  }),
);
```

`callBackend` fails with the kernel's `BackendUnavailable`, which the port's type allows, or with `BackendError` for any other status. The adapter turns the codes it expects into port errors and lets the rest die.

## Driving adapters

A driving adapter decodes its input with the command's `Schema`, calls the inbound port and maps the result to its transport. Input that doesn't decode is an outcome of the adapter, not of the use case.

```ts
// src/server/events/adapters/functions/createEventHandler.ts
import { Effect, Schema } from "effect";
import { CreateEventCommand, CreateEventUseCase, type CreateEventResult } from "~/server/events/application/ports/createEvent";

export type CreateEventResponse = CreateEventResult | { readonly _tag: "Invalid" };

/** What the createEvent server function runs. */
export const createEventHandler = (input: unknown) =>
  Schema.decodeUnknownEffect(CreateEventCommand)(input).pipe(
    Effect.flatMap((command) => CreateEventUseCase.use((useCase) => useCase.execute(command))),
    Effect.catchTag("SchemaError", () => Effect.succeed<CreateEventResponse>({ _tag: "Invalid" })),
  );
```

```ts
// src/server/events/adapters/functions/createEvent.ts
import { action } from "@solidjs/router";
import { Effect } from "effect";
import { appRuntime } from "~/server/runtime";
import { type CreateEventResponse, createEventHandler } from "./createEventHandler";

export const createEvent = action(async (input: unknown): Promise<CreateEventResponse> => {
  "use server";
  return appRuntime.runPromise(createEventHandler(input).pipe(Effect.tapCause(Effect.logError)));
}, "createEvent");
```

The HTTP adapter does the same for `/api/v1`, with `apiResponse` from `platform/` and a status per `_tag`: 201, 409 for `TitleTaken`, 400 for `Invalid`, 503 for `BackendUnavailable`. The route only runs it: `export const POST = (event: APIEvent) => appRuntime.runPromise(createEventApi(event.request));`.

Test both handlers with a stub inbound port, one test per outcome, so no backend runs:

```ts
const useCase = Layer.succeed(
  CreateEventUseCase,
  CreateEventUseCase.of({ execute: () => Effect.succeed({ _tag: "TitleTaken" }) }),
);
```

bun can't load the server function file itself, because `@solidjs/router` throws outside the browser. Keep it to the `runPromise` line.

## Wiring

`runtime.ts` is the composition root. It provides each use case with its driven adapters, and the adapters with the platform.

```ts
// src/server/runtime.ts
const appLayer = Layer.mergeAll(createEventLive).pipe(
  Layer.provide(eventsBackendGrpc),
  Layer.provide(backendTransportLive),
);

export const appRuntime = ManagedRuntime.make(appLayer);
```

## Orchestration

A BFF context earns a `domain/` when it combines backend data by rules of its own. For example, an event page shows the event from `events` and the reader's stay from `accommodations`, and decides whether to offer "find a place to sleep":

- `domain/eventOverview.ts` holds the `EventOverview` type and the pure rule `needsPlaceToSleep(overview)`, with unit tests.
- The use case calls both driven ports (`EventsBackend`, `AccommodationsBackend`), builds the `EventOverview`, applies the rule and returns a result DTO.
- `EventOverview` is the BFF's own entity. It holds what the page needs, not a copy of the backend's `Event`.
