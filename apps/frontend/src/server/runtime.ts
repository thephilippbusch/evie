import { Effect, Layer, ManagedRuntime } from "effect";
import { authDatabaseLive } from "~/server/platform/auth/authDatabase";
import { Auth, authLive } from "~/server/platform/auth/authLive";
import { sessionLive } from "~/server/platform/auth/sessionLive";
import { backendTransportLive } from "~/server/platform/backendTransport";
import { pingBackendGrpc } from "~/server/system/adapters/backend/pingBackendGrpc";
import { getPingLive } from "~/server/system/application/getPing";

/**
 * Every use case, provided with its backend adapters, which share one backend transport, and the
 * session. `Auth` stays in the output for the `/api/auth/*` route.
 */
const appLayer = Layer.mergeAll(getPingLive, sessionLive).pipe(
  Layer.provide(pingBackendGrpc),
  Layer.provide(backendTransportLive),
  Layer.provideMerge(authLive),
  Layer.provide(authDatabaseLive),
);

/** Runs the server's effects. Only server functions and API routes use it. */
export const appRuntime = ManagedRuntime.make(appLayer);

/**
 * Answers a request to BetterAuth's endpoints under `/api/auth/*`, such as sign-up, sign-in and
 * sign-out. Routes may import the runtime but not `platform/`, so the handler is exposed here.
 */
export const handleAuthRequest = (request: Request): Promise<Response> =>
  appRuntime.runPromise(Auth.use((auth) => Effect.promise(() => auth.handler(request))));
