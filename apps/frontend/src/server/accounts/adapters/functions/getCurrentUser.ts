import { query } from "@solidjs/router";
import { Effect } from "effect";
import { getRequestEvent } from "solid-js/web";
import {
  type CurrentUser,
  GetCurrentUserUseCase,
} from "~/server/accounts/application/ports/getCurrentUser";
import { appRuntime } from "~/server/runtime";

// Reads the session from the HTTP-only cookie the browser sends with the call.
export const getCurrentUser = query(async (): Promise<CurrentUser> => {
  "use server";
  const event = getRequestEvent();
  if (!event) {
    // A server function always runs inside a request; without one, nobody can tell who is signed in.
    throw new Error("getCurrentUser ran outside a request");
  }
  return appRuntime.runPromise(
    GetCurrentUserUseCase.use((useCase) => useCase.execute(event.request.headers)).pipe(
      Effect.tapCause(Effect.logError),
    ),
  );
}, "currentUser");
