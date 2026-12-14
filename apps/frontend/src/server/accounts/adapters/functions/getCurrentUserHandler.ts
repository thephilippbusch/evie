import { Effect, Option } from "effect";
import type { CurrentUser } from "~/server/accounts/application/currentUser";
import { Session } from "~/server/kernel/session";

/**
 * What the getCurrentUser server function runs, on the request's headers. A session store that
 * can't be reached counts as signed out, so pages still render and nothing trusts an unchecked
 * cookie; `Session` has already logged the failure.
 */
export const getCurrentUserHandler = (headers: Headers) =>
  Session.use((session) => session.current(headers)).pipe(
    Effect.map(
      Option.match({
        onNone: (): CurrentUser => ({ _tag: "SignedOut" }),
        onSome: (user): CurrentUser => ({ _tag: "SignedIn", user }),
      }),
    ),
    Effect.catchTag("AuthUnavailable", () => Effect.succeed<CurrentUser>({ _tag: "SignedOut" })),
  );
