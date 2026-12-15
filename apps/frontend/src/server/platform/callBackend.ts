import { type CallOptions, Code, ConnectError } from "@connectrpc/connect";
import { Data, Effect } from "effect";
import { BackendUnavailable } from "~/server/kernel/errors";
import type { UserId } from "~/server/kernel/session";
import { BackendToken } from "./backendToken";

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

const run = <A>(call: (options: CallOptions) => Promise<A>, headers?: HeadersInit) =>
  Effect.tryPromise({
    try: (signal) => call({ signal, timeoutMs: TIMEOUT_MS, ...(headers && { headers }) }),
    catch: toFailure,
  });

/** Runs one RPC of a public service, such as ping, with a deadline. Interrupting the effect cancels the call. */
export const callBackend = <A>(call: (options: CallOptions) => Promise<A>) => run(call);

/**
 * Runs one RPC as the verified user `userId`, with a deadline: it signs a user token and sends it
 * as `authorization: Bearer <jwt>`. The backend rejects every call but those to public services
 * without one. Interrupting the effect cancels the call.
 */
export const callBackendAs = <A>(userId: UserId, call: (options: CallOptions) => Promise<A>) =>
  BackendToken.use((tokens) => tokens.forUser(userId)).pipe(
    Effect.flatMap((token) => run(call, { authorization: `Bearer ${token}` })),
  );
