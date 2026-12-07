import { Effect } from "effect";

/** The body of every API response that failed unexpectedly. */
const internalError = { _tag: "InternalError" } as const;

/**
 * Turns an effect into the JSON response of an API route, with the status code
 * `statusOf` picks for its value. Any failure or defect is logged and answers
 * 500 with a generic body, so no cause reaches the client.
 */
export const apiResponse = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  statusOf: (value: A) => number,
): Effect.Effect<Response, never, R> =>
  effect.pipe(
    Effect.map((value) => Response.json(value, { status: statusOf(value) })),
    Effect.tapCause(Effect.logError),
    Effect.catchCause(() => Effect.succeed(Response.json(internalError, { status: 500 }))),
  );
