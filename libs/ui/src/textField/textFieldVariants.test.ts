import { describe, expect, test } from "bun:test";
import { cn } from "#utils/cn";
import { textFieldInputVariants } from "./textFieldVariants";

/** Splits a class string, so `toContain` matches whole classes, not substrings. */
const classesOf = (value: string): ReadonlyArray<string> => value.split(/\s+/);

describe("textFieldInputVariants", () => {
  test("keeps the input at least 44 px high", () => {
    expect(classesOf(textFieldInputVariants())).toContain("min-h-11");
  });

  test("keeps the minimum height when a caller adds its own classes", () => {
    expect(classesOf(cn(textFieldInputVariants(), "h-9"))).toContain("min-h-11");
  });

  test("shows the focus ring on keyboard focus", () => {
    expect(classesOf(textFieldInputVariants())).toContain("focus-visible:outline-ring");
  });

  test("marks an invalid input with the destructive border", () => {
    expect(classesOf(textFieldInputVariants())).toContain("data-invalid:border-destructive");
  });

  test("dims a disabled input", () => {
    expect(classesOf(textFieldInputVariants())).toContain("disabled:opacity-50");
  });
});
