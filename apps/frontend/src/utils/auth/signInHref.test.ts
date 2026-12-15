import { describe, expect, test } from "bun:test";
import { signInHref } from "./signInHref";

describe("signInHref", () => {
  test("returns the reader to the path after sign-in", () => {
    expect(signInHref("/events/1?tab=guests")).toBe(
      "/sign-in?redirectTo=%2Fevents%2F1%3Ftab%3Dguests",
    );
  });

  test("leaves out a target on another origin", () => {
    expect(signInHref("//evil.test")).toBe("/sign-in");
  });
});
