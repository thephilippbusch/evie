import { Layer, ManagedRuntime } from "effect";
import { backendTransportLive } from "~/server/platform/backendTransport";
import { pingClientLive } from "~/server/services/ping/pingClient";

/** Every live service of the server. The client services share one backend transport. */
const appLayer = Layer.mergeAll(pingClientLive).pipe(Layer.provide(backendTransportLive));

/** Runs the server's effects. Only server functions and API routes use it. */
export const appRuntime = ManagedRuntime.make(appLayer);
