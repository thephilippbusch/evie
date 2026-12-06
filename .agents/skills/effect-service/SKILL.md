---
name: effect-service
description: Builds a service for evie's frontend server (BFF) in idiomatic Effect 4, with a Context.Service, a Layer, Config, Schema, tagged errors, a server function and test layers. Use when adding server-side logic, settings or a server function to apps/frontend, or when asked to write Effect code.
---

# Effect service

Server and shared code in `apps/frontend` is idiomatic Effect 4. A service is a `Context.Service` that says what it offers, a `Layer` that builds it, and tests that swap the layer. Server functions and API routes run effects with one app runtime and return plain data; components never import Effect. All of it lives in `src/server/`, apart from the UI and the routes, as the `typescript-conventions` skill lays out.
For a client of a backend RPC, use the `grpc-e2e` skill, which builds on this one.

| Read                                           | When you                                                            |
| ---------------------------------------------- | ------------------------------------------------------------------- |
| [references/schema.md](references/schema.md)   | take in data from outside: arguments, responses, params             |
| [references/errors.md](references/errors.md)   | define, handle or map a failure                                     |
| [references/runtime.md](references/runtime.md) | add a layer to the runtime, or write a server function or API route |
| [references/testing.md](references/testing.md) | test a service, or a service that depends on another service        |

## First service only

1. In `apps/frontend/`: `bun add effect@^4`.
2. Create `src/server/runtime.ts` with the app runtime, as [references/runtime.md](references/runtime.md) shows.

## Files

| File                                             | Holds                                                                                        |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `src/server/services/<feature>/<service>.ts`     | the service class, its live layer, its errors and the schemas of what it takes in            |
| `src/server/services/<feature>/*.test.ts`        | tests with test layers, next to the file they test                                           |
| `src/server/services/<feature>/<feature>View.ts` | the effect a server function and an API route run, when its mapping to the view needs a test |
| `src/server/functions/<feature>/get<Thing>.ts`   | a server function, apart from the service so tests never load the router                     |
| `src/server/api/<feature>/<feature>Api.ts`       | the effect an API route runs: the view effect with `apiResponse` and its status codes        |
| `src/routes/api/v1/<path>.ts`                    | the API route: `export const GET = () => appRuntime.runPromise(<feature>Api)`                |
| `src/server/runtime.ts`                          | `appRuntime`: the one `ManagedRuntime` over every live layer                                 |

## Steps

1. Name the service for what it offers: `Invites`, `PingClient`. The file is camelCase: `src/server/services/invites/invites.ts`.
2. Declare the service class with `Context.Service` and the service's shape. A method that fails or does I/O returns an `Effect` with its errors in the type; a pure one returns a plain value.
3. Write the live layer, named in camelCase with a `Live` suffix: `invitesLive`. Read settings with `Config` and other services with `yield*` inside `Effect.gen`.
4. Decode everything that comes from outside with `Schema` where it enters ([references/schema.md](references/schema.md)).
5. Give each failure a `Data.TaggedError` ([references/errors.md](references/errors.md)).
6. Add the live layer to `appLayer` in `src/server/runtime.ts` ([references/runtime.md](references/runtime.md)).
7. Write the tests with test layers ([references/testing.md](references/testing.md)).
8. Document each new environment variable under Configuration in `apps/frontend/AGENTS.md`, in the table format `apps/backend/AGENTS.md` uses. Add the section if it doesn't exist yet.
9. Check with `moon run frontend:check frontend:test`. Use the `moon-run` skill.

## Example

```ts
// src/server/services/invites/invites.ts
import { Config, Context, Data, Effect, Layer, Schema } from "effect";

const InviteParams = Schema.Struct({ eventId: Schema.String.check(Schema.isUUID()) });
export type InviteParams = typeof InviteParams.Type;

/** The invite link's parameters are missing or malformed. */
export class InvalidInvite extends Data.TaggedError("InvalidInvite")<{
  readonly cause: Schema.SchemaError;
}> {}

/** Builds invite links for an event and reads them back. */
export class Invites extends Context.Service<
  Invites,
  {
    readonly linkFor: (eventId: string) => URL;
    readonly parse: (params: unknown) => Effect.Effect<InviteParams, InvalidInvite>;
  }
>()("Invites") {}

export const invitesLive = Layer.effect(
  Invites,
  Effect.gen(function* () {
    const appUrl = yield* Config.String("APP_URL");
    return Invites.of({
      linkFor: (eventId) => new URL(`/invites/${eventId}`, appUrl),
      parse: (params) =>
        Schema.decodeUnknownEffect(InviteParams)(params).pipe(
          Effect.mapError((cause) => new InvalidInvite({ cause })),
        ),
    });
  }),
);
```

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
- Only code in `src/server/` and API routes imports services, layers and `appRuntime`. `@evie/ui` and components stay free of Effect; they import from `src/server/` only types.
- One concept per module: a service and its own errors and schemas share a file; anything a second module needs moves to its own file.
- Never read or write `.env` files.

## Output

The service, its tests, its line in `src/server/runtime.ts` and any server function or API route, with `moon run frontend:check frontend:test` passing.
