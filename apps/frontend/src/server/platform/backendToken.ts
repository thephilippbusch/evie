import { Context, Effect, Layer } from "effect";
import { AuthUnavailable, type UserId } from "~/server/kernel/session";
import { Auth } from "./auth/authLive";
import { describeFailure } from "./auth/describeFailure";

/**
 * Signs the user token the backend needs on every call that isn't public: a JWT for the user,
 * valid for 5 minutes, which the backend checks against BetterAuth's key set.
 */
export class BackendToken extends Context.Service<
  BackendToken,
  { readonly forUser: (userId: UserId) => Effect.Effect<string, AuthUnavailable> }
>()("BackendToken") {}

/** `BackendToken` on BetterAuth's JWT plugin; the issuer, audience and expiry come from its config. */
export const backendTokenLive = Layer.effect(
  BackendToken,
  Effect.gen(function* () {
    const auth = yield* Auth;
    return BackendToken.of({
      forUser: (userId) =>
        Effect.tryPromise({
          try: () => auth.api.signJWT({ body: { payload: { sub: userId } } }),
          catch: describeFailure,
        }).pipe(
          Effect.map(({ token }) => token),
          Effect.tapError((failure) =>
            Effect.logError("BetterAuth couldn't sign a backend token", failure),
          ),
          Effect.mapError(() => new AuthUnavailable()),
        ),
    });
  }),
);
