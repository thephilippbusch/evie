import { pingApi } from "~/server/api/ping/pingApi";
import { appRuntime } from "~/server/runtime";

// GET /api/v1/ping for the mobile apps. Public data: ping needs no session.
export const GET = () => appRuntime.runPromise(pingApi);
