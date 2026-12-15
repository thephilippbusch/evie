/** Why a verification link didn't confirm the address. */
export type VerificationProblem = "expired" | "invalid";

/**
 * Reads the `error` query parameter that BetterAuth adds when it sends the reader back from a
 * verification link, such as `TOKEN_EXPIRED` or `INVALID_TOKEN`. Without one, the link worked.
 */
export const verificationProblem = (error: unknown): VerificationProblem | undefined => {
  if (error === undefined) {
    return undefined;
  }
  return error === "TOKEN_EXPIRED" ? "expired" : "invalid";
};
