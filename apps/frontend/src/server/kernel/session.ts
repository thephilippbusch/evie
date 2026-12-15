import { Context, Data, type Effect, type Option, Schema } from "effect";

/** The BetterAuth user ID. Every context stores it as an opaque value. */
export const UserId = Schema.String.pipe(Schema.brand("UserId"));
export type UserId = typeof UserId.Type;

/** The person behind a valid session cookie. */
export const SignedInUser = Schema.Struct({
  userId: UserId,
  name: Schema.String,
  email: Schema.String,
});
export type SignedInUser = typeof SignedInUser.Type;

/**
 * The session store can't be reached, so nobody can tell whether the reader is signed in. It
 * carries no cause: database errors quote the query's parameters, and those hold the session token.
 */
export class AuthUnavailable extends Data.TaggedError("AuthUnavailable") {}

/** Reads the signed-in user from a request's session cookie. */
export class Session extends Context.Service<
  Session,
  {
    /** `None` when the request has no session cookie, or one that expired or was signed out. */
    readonly current: (
      headers: Headers,
    ) => Effect.Effect<Option.Option<SignedInUser>, AuthUnavailable>;
  }
>()("kernel/Session") {}
