# Step 6: the BFF use case and backend adapter

The frontend server calls the backend with [Connect-ES](https://connectrpc.com/docs/node/using-clients) v2 over gRPC, using the protobuf-es v2 code in `@evie/proto`. Build the BFF context with the `clean-architecture` and `effect-service` skills: an inbound port with its result, a driven port for the backend in the context's own words, the use case's layer and a Connect adapter. The adapter calls the RPC, decodes the response into the port's type with `Schema`, and turns status codes into port errors. Protobuf messages never leave it.

The example is ping, in the layout #137 moves the scaffold to: a `system` context in `src/server/system/`. Until then, the scaffold's `PingClient` in `src/server/services/ping/` plays both the port and the adapter.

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
- The backend serves plaintext gRPC with no auth of its own, so it stays on the internal network: no host port in `compose.yaml` or a deployment, and `BACKEND_URL` always points to an internal address.

### `src/server/platform/callBackend.ts`

```ts
import { type CallOptions, Code, ConnectError } from "@connectrpc/connect";
import { Data, Effect } from "effect";
import { BackendUnavailable } from "~/server/kernel/errors";

/** How long one backend call may take. */
const TIMEOUT_MS = 5000;

/** The backend answered with a status code that the adapter didn't turn into a port error. */
export class BackendError extends Data.TaggedError("BackendError")<{
  readonly code: Code;
  readonly cause: ConnectError;
}> {}

const toFailure = (cause: unknown): BackendUnavailable | BackendError => {
  const error = ConnectError.from(cause);
  if (error.code === Code.Unavailable || error.code === Code.DeadlineExceeded) {
    return new BackendUnavailable({ cause: error });
  }
  return new BackendError({ code: error.code, cause: error });
};

/** Runs one RPC with a deadline. Interrupting the effect cancels the call. */
export const callBackend = <A>(call: (options: CallOptions) => Promise<A>) =>
  Effect.tryPromise({
    try: (signal) => call({ signal, timeoutMs: TIMEOUT_MS }),
    catch: toFailure,
  });
```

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

## Runtime

Provide the use case with the adapter, and the adapter with the transport:

```ts
// src/server/runtime.ts
const appLayer = Layer.mergeAll(getPingLive).pipe(
  Layer.provide(pingBackendGrpc),
  Layer.provide(backendTransportLive),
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
