---
name: effect-service
description: Builds services for evie's frontend server (BFF) in idiomatic Effect 4, with ports as Context.Service, use case and adapter Layers, Config, Schema, tagged errors, server functions and test layers. Use when adding server-side logic, settings or a server function to apps/frontend, or when asked to write Effect code.
---

# Effect service

Server and shared code in `apps/frontend` is idiomatic Effect 4. Every port is a `Context.Service` that says what it offers, and a `Layer` implements it: a use case for an inbound port, an adapter for a driven port. Server functions and API routes are driving adapters: they run effects with one app runtime and return plain data. Components never import Effect.
The `clean-architecture` skill decides which context and layer each piece goes in; this skill covers how to write it in Effect. For a client of a backend RPC, use the `grpc-e2e` skill, which builds on this one.

| Read                                           | When you                                                            |
| ---------------------------------------------- | ------------------------------------------------------------------- |
| [references/schema.md](references/schema.md)   | take in data from outside: arguments, responses, params             |
| [references/errors.md](references/errors.md)   | define, handle or map a failure                                     |
| [references/runtime.md](references/runtime.md) | add a layer to the runtime, or write a server function or API route |
| [references/testing.md](references/testing.md) | test a use case, an adapter, or a server function's effect          |

## First service only

1. In `apps/frontend/`: `bun add effect@^4`.
2. Create `src/server/runtime.ts` with the app runtime, as [references/runtime.md](references/runtime.md) shows.

## Files

| File (under `src/server/`)                     | Holds                                                                                                      |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `<context>/application/ports/<port>.ts`        | a port: the `Context.Service` class, with its command, query or result schemas and its errors              |
| `<context>/application/<useCase>.ts`           | the use case's live layer, which implements its inbound port                                               |
| `<context>/adapters/<technology>/<adapter>.ts` | a driven adapter's live layer, such as `adapters/backend/eventsBackendGrpc.ts`                             |
| `<context>/adapters/functions/<name>.ts`       | a server function; the effect it runs sits beside it in `<name>Handler.ts`, so tests never load the router |
| `<context>/adapters/http/<name>Api.ts`         | the effect an API route runs: the inbound port with `apiResponse` and its status codes                     |
| `*.test.ts`                                    | tests with test layers, next to the file they test                                                         |
| `kernel/`, `platform/`                         | types every context shares; infrastructure such as the transport, `callBackend` and `apiResponse`          |
| `runtime.ts`                                   | `appRuntime`: the composition root, one `ManagedRuntime` over every live layer                             |

The API route itself is `src/routes/api/v1/<path>.ts`: `export const GET = () => appRuntime.runPromise(<name>Api)`.
The ping scaffold still uses the earlier `services/`, `functions/`, `api/` and `backend/` folders until #137 moves it. Write new code in the layout above.

## Steps

1. Find the context and the layer of each piece with the `clean-architecture` skill.
2. Name each service for what it offers: an inbound port `<UseCase>UseCase` with one `execute` method, a driven port for what the use case needs, such as `EventsBackend` or `InviteLinks`. The file is camelCase: `application/ports/inviteLinks.ts`.
3. Declare the service class with `Context.Service`, its shape and the key `"<context>/<Name>"`. A method that fails or does I/O returns an `Effect` with its errors in the type; a pure one returns a plain value.
4. Write the live layer in its layer: a use case in `application/`, named `<useCase>Live`; an adapter in `adapters/`, named for its technology, such as `eventsBackendGrpc`. Get other services with `yield*` inside `Effect.gen`. Read settings with `Config` only in adapters and `platform/`.
5. Decode everything that comes from outside with `Schema` where it enters ([references/schema.md](references/schema.md)).
6. Give each failure a `Data.TaggedError` ([references/errors.md](references/errors.md)).
7. Provide the live layers in `src/server/runtime.ts` ([references/runtime.md](references/runtime.md)).
8. Write the tests with test layers ([references/testing.md](references/testing.md)).
9. Document each new environment variable under Configuration in `apps/frontend/AGENTS.md`, in the table format `apps/backend/AGENTS.md` uses.
10. Check with `moon run frontend:check frontend:test root:check-architecture`. Use the `moon-run` skill.

## Example

A driven port, and its adapter that reads a setting:

```ts
// src/server/invites/application/ports/inviteLinks.ts
import { Context } from "effect";

/** Builds the link people open to answer an invitation. */
export class InviteLinks extends Context.Service<
  InviteLinks,
  { readonly linkFor: (eventId: string) => URL }
>()("invites/InviteLinks") {}
```

```ts
// src/server/invites/adapters/config/inviteLinksFromConfig.ts
import { Config, Effect, Layer } from "effect";
import { InviteLinks } from "~/server/invites/application/ports/inviteLinks";

export const inviteLinksFromConfig = Layer.effect(
  InviteLinks,
  Effect.gen(function* () {
    const appUrl = yield* Config.String("APP_URL");
    return InviteLinks.of({ linkFor: (eventId) => new URL(`/invites/${eventId}`, appUrl) });
  }),
);
```

The `clean-architecture` skill shows an inbound port, its use case and both kinds of driving adapter.

## Config

| Setting               | Read it with                                                                            |
| --------------------- | --------------------------------------------------------------------------------------- |
| text                  | `Config.String("NAME")`                                                                 |
| number or flag        | `Config.Int("NAME")`, `Config.Boolean("NAME")`                                          |
| secret                | `Config.Redacted("NAME")`; unwrap with `Redacted.value` only where it is used           |
| optional with default | `.pipe(Config.withDefault(value))`, only when the default is right in every environment |

A missing or invalid variable fails the layer, and with it the server function, with a `ConfigError` that names the variable.

## Rules

- Services and errors are classes, because Effect declares them that way; everything else follows the `typescript-conventions` skill. `Effect.gen` takes a `function*` expression, since arrow functions can't be generators.
- Never read `process.env` and never `throw`. Effects run only through `appRuntime`, in server function bodies and API route handlers; outside tests, never call `Effect.runPromise` elsewhere.
- Domain and application code import only `effect`, their own context and the kernel; `Config` and every other technology stay in adapters and `platform/`.
- Only code in `src/server/` and API routes imports services, layers and `appRuntime`. `@evie/ui` and components stay free of Effect; they import from `src/server/` only types.
- One concept per module: a port and its own DTOs and errors share a file; anything a second module needs moves to its own file.
- Never read or write `.env` files.

## Output

The ports, layers and adapters with their tests, their wiring in `src/server/runtime.ts` and any server function or API route, with `moon run frontend:check frontend:test root:check-architecture` passing.
