import { appRuntime } from "~/server/runtime";
import { pingApi } from "~/server/system/adapters/http/pingApi";

// GET /api/v1/ping for the mobile apps. Public data: ping needs no session.
export const GET = () => appRuntime.runPromise(pingApi);
