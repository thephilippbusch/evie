import { describe, expect, test } from "bun:test";
import { safeRedirect } from "./safeRedirect";

describe("safeRedirect", () => {
  test("accepts a path on this site", () => {
    expect(safeRedirect("/events/1?tab=guests#top")).toBe("/events/1?tab=guests#top");
  });

  test("accepts the root path", () => {
    expect(safeRedirect("/")).toBe("/");
  });

  test.each([
    ["a protocol-relative URL", "//evil.test"],
    ["a backslash that browsers read as a slash", "/\\evil.test"],
    ["a tab that browsers drop", "/\t/evil.test"],
    ["a full URL", "https://evil.test/"],
    ["a javascript: URL", "javascript:alert(1)"],
    ["a relative path", "events"],
    ["an empty value", ""],
  ])("rejects %s", (_, value) => {
    expect(safeRedirect(value)).toBeUndefined();
  });

  test("rejects a value that isn't a string", () => {
    expect(safeRedirect(["/a", "/b"])).toBeUndefined();
    expect(safeRedirect(undefined)).toBeUndefined();
  });
});
