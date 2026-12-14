import { query } from "@solidjs/router";
import { Effect } from "effect";
import { getRequestEvent } from "solid-js/web";
import type { CurrentUser } from "~/server/accounts/application/currentUser";
import { appRuntime } from "~/server/runtime";
import { getCurrentUserHandler } from "./getCurrentUserHandler";

// Reads the session from the HTTP-only cookie the browser sends with the call.
export const getCurrentUser = query(async (): Promise<CurrentUser> => {
  "use server";
  const headers = getRequestEvent()?.request.headers ?? new Headers();
  return appRuntime.runPromise(
    getCurrentUserHandler(headers).pipe(Effect.tapCause(Effect.logError)),
  );
}, "currentUser");
