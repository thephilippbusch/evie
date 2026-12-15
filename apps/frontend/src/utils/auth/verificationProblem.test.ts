import { describe, expect, test } from "bun:test";
import { verificationProblem } from "./verificationProblem";

describe("verificationProblem", () => {
  test("finds no problem without an error", () => {
    expect(verificationProblem(undefined)).toBeUndefined();
  });

  test("reads TOKEN_EXPIRED as an expired link", () => {
    expect(verificationProblem("TOKEN_EXPIRED")).toBe("expired");
  });

  test("reads any other error as an invalid link", () => {
    for (const error of ["INVALID_TOKEN", "USER_NOT_FOUND", "", ["TOKEN_EXPIRED"]]) {
      expect(verificationProblem(error)).toBe("invalid");
    }
  });
});
