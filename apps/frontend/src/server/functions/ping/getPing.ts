import { query } from "@solidjs/router";
import { Effect } from "effect";
import { appRuntime } from "~/server/runtime";
import { type PingView, pingView } from "~/server/services/ping/pingView";

// Public data: ping needs no session.
export const getPing = query(async (): Promise<PingView> => {
  "use server";
  return appRuntime.runPromise(pingView.pipe(Effect.tapCause(Effect.logError)));
}, "ping");
