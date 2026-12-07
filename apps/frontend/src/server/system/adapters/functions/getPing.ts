import { query } from "@solidjs/router";
import { Effect } from "effect";
import { appRuntime } from "~/server/runtime";
import { GetPingUseCase, type PingResult } from "~/server/system/application/ports/getPing";

// Public data: ping needs no session.
export const getPing = query(async (): Promise<PingResult> => {
  "use server";
  return appRuntime.runPromise(
    GetPingUseCase.use((useCase) => useCase.execute).pipe(Effect.tapCause(Effect.logError)),
  );
}, "ping");
