import { Layer, ManagedRuntime } from "effect";
import { getCurrentUserLive } from "~/server/accounts/application/getCurrentUser";
import { authDatabaseLive } from "~/server/platform/auth/authDatabase";
import { authHandler } from "~/server/platform/auth/authHandler";
import { authLive } from "~/server/platform/auth/authLive";
import { sessionLive } from "~/server/platform/auth/sessionLive";
import { backendTokenLive } from "~/server/platform/backendToken";
import { backendTransportLive } from "~/server/platform/backendTransport";
import { pingBackendGrpc } from "~/server/system/adapters/backend/pingBackendGrpc";
import { getPingLive } from "~/server/system/application/getPing";

/**
 * Every use case, provided with its backend adapters, which share one backend transport and sign
 * their user tokens with `BackendToken`, and with the session on BetterAuth. `Session` stays in the
 * output for server functions that check the user, and `Auth` for the `/api/auth/*` route.
 */
const appLayer = Layer.mergeAll(getPingLive, getCurrentUserLive).pipe(
  Layer.provide(pingBackendGrpc),
  Layer.provide(backendTransportLive),
  Layer.provide(backendTokenLive),
  Layer.provideMerge(sessionLive),
  Layer.provideMerge(authLive),
  Layer.provide(authDatabaseLive),
);

/** Runs the server's effects. Only server functions and API routes use it. */
export const appRuntime = ManagedRuntime.make(appLayer);

/**
 * Runs `authHandler` for the `/api/auth/*` route. Routes may import the runtime but not
 * `platform/`, so the route reaches the handler through here.
 */
export const handleAuthRequest = (request: Request): Promise<Response> =>
  appRuntime.runPromise(authHandler(request));
