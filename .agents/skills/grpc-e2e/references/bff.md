# Step 6: the BFF use case and backend adapter

The frontend server calls the backend with [Connect-ES](https://connectrpc.com/docs/node/using-clients) v2 over gRPC, using the protobuf-es v2 code in `@evie/proto`. Build the BFF context with the `clean-architecture` and `effect-service` skills: an inbound port with its result, a driven port for the backend in the context's own words, the use case's layer and a Connect adapter. The adapter calls the RPC, decodes the response into the port's type with `Schema`, and turns status codes into port errors. Protobuf messages never leave it.

The example is ping, the `system` context in `src/server/system/`.

## First RPC

1. Follow the First service only steps of the `effect-service` skill: they install `effect` and create `src/server/runtime.ts`.
2. In `apps/frontend/`: `bun add @connectrpc/connect@^2 @connectrpc/connect-node@^2`.
3. Add `"@evie/proto": "workspace:*"` to `dependencies` in `apps/frontend/package.json`, next to `@evie/ui`, and run `bun install`.
4. Add `'proto'` to `dependsOn` in `apps/frontend/moon.yml`.
5. Create the shared files below: `BackendUnavailable` in the kernel, the transport and `callBackend` in the platform.
6. Document `BACKEND_URL` under Configuration in `apps/frontend/AGENTS.md`, and set it on the `frontend` service in `compose.yaml`: `BACKEND_URL: http://backend:50051`. For `bun run dev` next to `cargo run`, set `BACKEND_URL=http://127.0.0.1:50051`.

### `src/server/kernel/errors.ts`

```ts
import { Data } from "effect";

/** The backend can't be reached or didn't answer in time. Driven ports to the backend fail with it. */
export class BackendUnavailable extends Data.TaggedError("BackendUnavailable")<{
  readonly cause: unknown;
}> {}
```

### `src/server/platform/backendTransport.ts`

```ts
import type { Transport } from "@connectrpc/connect";
import { createGrpcTransport } from "@connectrpc/connect-node";
import { Config, Context, Effect, Layer } from "effect";

/** The gRPC connection to the backend, shared by every backend adapter. */
export class BackendTransport extends Context.Service<BackendTransport, Transport>()("BackendTransport") {}

export const backendTransportLive = Layer.effect(
  BackendTransport,
  Effect.map(Config.String("BACKEND_URL"), (baseUrl) => createGrpcTransport({ baseUrl })),
);
```

- `BACKEND_URL` has no default: a missing value fails the layer with a `ConfigError` on the first call, instead of silently calling localhost.
- The backend serves plaintext gRPC, so it stays on the internal network: no host port in `compose.yaml` or a deployment, and `BACKEND_URL` always points to an internal address.

### `src/server/platform/callBackend.ts`

Runs one RPC with a 5-second deadline, cancels it when the effect is interrupted, and turns `Unavailable` and `DeadlineExceeded` into `BackendUnavailable` and every other code into `BackendError`, which the adapter maps.

| Function                      | For                                                                                       |
| ----------------------------- | ----------------------------------------------------------------------------------------- |
| `callBackend(call)`           | an RPC of a public service: `evie.ping.v1.PingService`                                    |
| `callBackendAs(userId, call)` | every other RPC: it signs a user token with `BackendToken` and sends it as a bearer token |

## The driven port

In `application/ports/`, named for what the use case needs. Its type is the BFF's own; its errors are port errors.

```ts
// src/server/system/application/ports/pingBackend.ts
import { Context, type Effect } from "effect";
import type { BackendUnavailable } from "~/server/kernel/errors";

/** Asks the backend for its version. */
export class PingBackend extends Context.Service<
  PingBackend,
  { readonly ping: Effect.Effect<{ readonly version: string }, BackendUnavailable> }
>()("system/PingBackend") {}
```

## The backend adapter

`adapters/backend/<area>BackendGrpc.ts`. The response is decoded into the port's type, so nothing past the adapter sees protobuf messages, and proto3's empty defaults can't slip through.

```ts
// src/server/system/adapters/backend/pingBackendGrpc.ts
import { createClient } from "@connectrpc/connect";
import { PingService } from "@evie/proto/evie/ping/v1/ping_pb";
import { Effect, Layer, Schema } from "effect";
import { PingBackend } from "~/server/system/application/ports/pingBackend";
import { BackendTransport } from "~/server/platform/backendTransport";
import { callBackend } from "~/server/platform/callBackend";

const Ping = Schema.Struct({ version: Schema.Trim.check(Schema.isNonEmpty()) });

export const pingBackendGrpc = Layer.effect(
  PingBackend,
  Effect.gen(function* () {
    const client = createClient(PingService, yield* BackendTransport);
    return PingBackend.of({
      ping: callBackend((options) => client.ping({}, options)).pipe(
        // The port names no other status: an unexpected one is a bug.
        Effect.catchTag("BackendError", Effect.die),
        Effect.flatMap(Schema.decodeUnknownEffect(Ping)),
        // Both sides share the definitions, so a response that doesn't decode is a bug.
        Effect.catchTag("SchemaError", Effect.die),
      ),
    });
  }),
);
```

Turn a status code the port names into its error; let the rest die:

```ts
getUnit: (unitId) =>
  callBackend((options) => client.getUnit({ unitId }, options)).pipe(
    Effect.catchTag("BackendError", (error) =>
      error.code === Code.NotFound ? Effect.fail(new UnitNotFound({ unitId })) : Effect.die(error),
    ),
    Effect.flatMap((response) => Schema.decodeUnknownEffect(Unit)(response.unit)),
    Effect.catchTag("SchemaError", Effect.die),
  ),
```

Request fields are camelCase in TypeScript: `unit_id` becomes `unitId`.

## User-scoped calls

Every RPC but ping's needs the verified user. The port method takes the user's `UserId` from the kernel, which the server function got from `Session`, and the adapter calls with `callBackendAs`. It needs `BackendToken`, so the adapter takes the service when its layer is built and provides it to each call; the port's type stays free of it:

```ts
// src/server/accommodations/adapters/backend/unitsBackendGrpc.ts
export const unitsBackendGrpc = Layer.effect(
  UnitsBackend,
  Effect.gen(function* () {
    const client = createClient(UnitService, yield* BackendTransport);
    const tokens = yield* BackendToken;
    return UnitsBackend.of({
      getUnit: (userId, unitId) =>
        callBackendAs(userId, (options) => client.getUnit({ unitId }, options)).pipe(
          Effect.provideService(BackendToken, tokens),
          // Signing failed: BetterAuth's database is down, as for a session lookup.
          Effect.catchTag("AuthUnavailable", (error) => Effect.fail(new BackendUnavailable({ cause: error }))),
          Effect.catchTag("BackendError", (error) =>
            error.code === Code.NotFound ? Effect.fail(new UnitNotFound({ unitId })) : Effect.die(error),
          ),
          Effect.flatMap((response) => Schema.decodeUnknownEffect(Unit)(response.unit)),
          Effect.catchTag("SchemaError", Effect.die),
        ),
    });
  }),
);
```

- `BackendToken`, in `src/server/platform/backendToken.ts`, signs a JWT for the user with BetterAuth's JWT plugin: EdDSA, valid for 5 minutes, issuer `BETTER_AUTH_URL`, audience `evie-backend`. The backend checks it against `/api/auth/jwks`.
- An `Unauthenticated` from the backend means the token was missing or invalid: a bug in the BFF, so let it die.
- Test the adapter with a stub `BackendToken`, as `src/server/platform/callBackend.test.ts` does, and the in-memory backend below.

## Runtime

Provide the use case with the adapter, and the adapter with the transport. `BackendToken` comes from `backendTokenLive`, which `runtime.ts` already provides:

```ts
// src/server/runtime.ts
const appLayer = Layer.mergeAll(getPingLive).pipe(
  Layer.provide(pingBackendGrpc),
  Layer.provide(backendTransportLive),
  Layer.provide(backendTokenLive),
  // … the session and BetterAuth layers
);
```

## Test

Test the adapter against an in-memory backend: `createRouterTransport` from `@connectrpc/connect` serves the service from plain functions, so the test needs no server and no mocks.

```ts
// src/server/system/adapters/backend/pingBackendGrpc.test.ts
import { Code, ConnectError, createRouterTransport } from "@connectrpc/connect";
import { PingService } from "@evie/proto/evie/ping/v1/ping_pb";
import { describe, expect, test } from "bun:test";
import { Effect, Layer } from "effect";
import { PingBackend } from "~/server/system/application/ports/pingBackend";
import { BackendTransport } from "~/server/platform/backendTransport";
import { pingBackendGrpc } from "./pingBackendGrpc";

const backendAnswering = (ping: () => { version: string }) =>
  pingBackendGrpc.pipe(
    Layer.provide(
      Layer.succeed(
        BackendTransport,
        createRouterTransport(({ service }) => {
          service(PingService, { ping });
        }),
      ),
    ),
  );

const ping = PingBackend.use((backend) => backend.ping);

describe("pingBackendGrpc", () => {
  test("returns the backend's version", async () => {
    const backend = backendAnswering(() => ({ version: "0.1.0" }));

    const result = await Effect.runPromise(ping.pipe(Effect.provide(backend)));

    expect(result.version).toBe("0.1.0");
  });

  test("fails with BackendUnavailable when the backend is down", async () => {
    const backend = backendAnswering(() => {
      throw new ConnectError("connection refused", Code.Unavailable);
    });

    const error = await Effect.runPromise(Effect.flip(ping).pipe(Effect.provide(backend)));

    expect(error._tag).toBe("BackendUnavailable");
  });
});
```

Cover each port error the adapter returns, an unexpected status code, and a response that doesn't decode (`Effect.runPromiseExit` and `Exit.isFailure`).
