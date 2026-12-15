/** The texts under `auth.errors` in the dictionaries. */
export type AuthErrorKey =
  | "invalidCredentials"
  | "emailNotVerified"
  | "emailTaken"
  | "invalidEmail"
  | "passwordTooShort"
  | "passwordTooLong"
  | "tooManyAttempts"
  | "generic";

/** What the BetterAuth client reports for a failed request. */
type AuthFailure = {
  readonly code?: string | undefined;
  readonly status?: number | undefined;
};

/**
 * Picks the text for a failed sign-in, sign-up or request for a new link from BetterAuth's error
 * code. The server's own message is English and may change, so the page never shows it.
 */
export const authErrorKey = (failure: AuthFailure): AuthErrorKey => {
  // BetterAuth's rate limit answers 429 without a code.
  if (failure.status === 429) {
    return "tooManyAttempts";
  }
  switch (failure.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return "invalidCredentials";
    case "EMAIL_NOT_VERIFIED":
      return "emailNotVerified";
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "emailTaken";
    case "INVALID_EMAIL":
      return "invalidEmail";
    case "PASSWORD_TOO_SHORT":
      return "passwordTooShort";
    case "PASSWORD_TOO_LONG":
      return "passwordTooLong";
    default:
      return "generic";
  }
};
