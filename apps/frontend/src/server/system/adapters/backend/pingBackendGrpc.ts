import { createClient } from "@connectrpc/connect";
import { PingService } from "@evie/proto/evie/ping/v1/ping_pb";
import { Effect, Layer, Schema } from "effect";
import { BackendTransport } from "~/server/platform/backendTransport";
import { callBackend } from "~/server/platform/callBackend";
import { PingBackend } from "~/server/system/application/ports/pingBackend";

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
