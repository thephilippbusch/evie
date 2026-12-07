import { Layer, ManagedRuntime } from "effect";
import { backendTransportLive } from "~/server/platform/backendTransport";
import { pingBackendGrpc } from "~/server/system/adapters/backend/pingBackendGrpc";
import { getPingLive } from "~/server/system/application/getPing";

/** Every use case, provided with its backend adapters, which share one backend transport. */
const appLayer = Layer.mergeAll(getPingLive).pipe(
  Layer.provide(pingBackendGrpc),
  Layer.provide(backendTransportLive),
);

/** Runs the server's effects. Only server functions and API routes use it. */
export const appRuntime = ManagedRuntime.make(appLayer);
