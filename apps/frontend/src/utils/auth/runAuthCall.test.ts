import { describe, expect, spyOn, test } from "bun:test";
import { type AuthCallResult, runAuthCall } from "./runAuthCall";

/** Runs `call` and records the steps that followed it, in order. */
const runRecording = async (call: () => Promise<AuthCallResult>) => {
  const steps: Array<string> = [];
  const result = await runAuthCall({
    call,
    revalidate: async () => {
      steps.push("revalidate");
    },
    navigate: () => {
      steps.push("navigate");
    },
  });
  return { result, steps };
};

describe("runAuthCall", () => {
  test("reloads the current user, then navigates, after a success", async () => {
    const { result, steps } = await runRecording(async () => ({ error: null }));

    expect(result).toBeUndefined();
    expect(steps).toEqual(["revalidate", "navigate"]);
  });

  test("returns the text key of the error code and stays on the page", async () => {
    const { result, steps } = await runRecording(async () => ({
      error: { code: "INVALID_EMAIL_OR_PASSWORD", status: 401 },
    }));

    expect(result).toBe("invalidCredentials");
    expect(steps).toEqual([]);
  });

  test("logs a thrown error and returns the generic text key", async () => {
    const consoleError = spyOn(console, "error").mockImplementation(() => {});
    const failure = new TypeError("Failed to fetch");

    const { result, steps } = await runRecording(async () => {
      throw failure;
    });
    // Restoring the spy clears its calls, so they're read first.
    const logged = consoleError.mock.calls;
    consoleError.mockRestore();

    expect(result).toBe("generic");
    expect(steps).toEqual([]);
    expect(logged).toEqual([["The auth request failed", failure]]);
  });
});
