import { Effect } from "effect";
import { Auth } from "./authLive";
import { describeFailure } from "./describeFailure";

/**
 * Answers a request to BetterAuth's endpoints under `/api/auth/*`, such as sign-up, sign-in and
 * sign-out. BetterAuth answers its own errors; a rejection is logged by name only, since the
 * request holds passwords and cookies, and answers 500 with a generic body.
 */
export const authHandler = (request: Request) =>
  Auth.use((auth) =>
    Effect.tryPromise({ try: () => auth.handler(request), catch: describeFailure }),
  ).pipe(
    Effect.catch((failure) =>
      Effect.logError("BetterAuth couldn't answer the request", failure).pipe(
        Effect.as(Response.json({ _tag: "InternalError" }, { status: 500 })),
      ),
    ),
  );
