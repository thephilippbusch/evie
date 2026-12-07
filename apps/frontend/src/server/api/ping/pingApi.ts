import { apiResponse } from "~/server/platform/apiResponse";
import { pingView } from "~/server/services/ping/pingView";

/** The ping API's response: 200 with the version, or 503 while the backend can't be reached. */
export const pingApi = apiResponse(pingView, (view) => (view._tag === "Reachable" ? 200 : 503));
