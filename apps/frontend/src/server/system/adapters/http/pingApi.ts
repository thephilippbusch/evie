import { apiResponse } from "~/server/platform/apiResponse";
import { GetPingUseCase } from "~/server/system/application/ports/getPing";

/** The ping API's response: 200 with the version, or 503 while the backend can't be reached. */
export const pingApi = apiResponse(
  GetPingUseCase.use((useCase) => useCase.execute),
  (result) => (result._tag === "Reachable" ? 200 : 503),
);
