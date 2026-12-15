import { query, redirect } from "@solidjs/router";
import { Effect } from "effect";
import { getRequestEvent } from "solid-js/web";
import {
  type AccountUser,
  GetCurrentUserUseCase,
} from "~/server/accounts/application/ports/getCurrentUser";
import { appRuntime } from "~/server/runtime";
import { signInHref } from "~/utils/auth/signInHref";

/**
 * The signed-in user, for a page that only signed-in users may see. A signed-out reader is
 * redirected to sign-in, which brings them back to `redirectTo`, the page's own path. A protected
 * page calls it in its `preload` and in `createAsync`.
 */
export const requireSignedIn = query(async (redirectTo: unknown): Promise<AccountUser> => {
  "use server";
  const event = getRequestEvent();
  if (!event) {
    // A server function always runs inside a request; without one, nobody can tell who is signed in.
    throw new Error("requireSignedIn ran outside a request");
  }
  const current = await appRuntime.runPromise(
    GetCurrentUserUseCase.use((useCase) => useCase.execute(event.request.headers)).pipe(
      Effect.tapCause(Effect.logError),
    ),
  );
  if (current._tag === "SignedOut") {
    throw redirect(signInHref(redirectTo));
  }
  return current.user;
}, "requireSignedIn");
