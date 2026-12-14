import { Data } from "effect";

/** The backend can't be reached or didn't answer in time. Driven ports to the backend fail with it. */
export class BackendUnavailable extends Data.TaggedError("BackendUnavailable")<{
  readonly cause: unknown;
}> {}

/** The request has no valid session. Server functions that need a signed-in user fail with it. */
export class Unauthenticated extends Data.TaggedError("Unauthenticated") {}
