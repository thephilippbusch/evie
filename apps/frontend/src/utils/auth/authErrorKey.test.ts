import { describe, expect, test } from "bun:test";
import { authErrorKey } from "./authErrorKey";

describe("authErrorKey", () => {
  const cases = [
    ["INVALID_EMAIL_OR_PASSWORD", "invalidCredentials"],
    ["EMAIL_NOT_VERIFIED", "emailNotVerified"],
    ["USER_ALREADY_EXISTS", "emailTaken"],
    ["USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL", "emailTaken"],
    ["INVALID_EMAIL", "invalidEmail"],
    ["PASSWORD_TOO_SHORT", "passwordTooShort"],
    ["PASSWORD_TOO_LONG", "passwordTooLong"],
  ] as const;

  for (const [code, key] of cases) {
    test(`shows ${key} for ${code}`, () => {
      expect(authErrorKey({ code, status: 400 })).toBe(key);
    });
  }

  test("shows tooManyAttempts when the rate limit answers 429", () => {
    expect(authErrorKey({ status: 429 })).toBe("tooManyAttempts");
  });

  test("shows the generic text for a code it doesn't know", () => {
    expect(authErrorKey({ code: "FAILED_TO_CREATE_USER", status: 422 })).toBe("generic");
  });

  test("shows the generic text without a code, such as when the network fails", () => {
    expect(authErrorKey({})).toBe("generic");
  });
});
