import { describe, expect, test } from "bun:test";
import { flatten } from "@solid-primitives/i18n";
import { de } from "./de";
import { type Dictionary, en } from "./en";

const keysOf = (dictionary: Dictionary) => Object.keys(flatten(dictionary)).toSorted();

describe("dictionaries", () => {
  test("German and English have the same keys", () => {
    expect(keysOf(de)).toEqual(keysOf(en));
  });

  test("no text is empty", () => {
    for (const dictionary of [de, en]) {
      const texts = Object.values(flatten(dictionary)).filter((value) => typeof value === "string");
      expect(texts).not.toContain("");
    }
  });
});
