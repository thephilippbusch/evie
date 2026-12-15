import { describe, expect, test } from "bun:test";
import { readFormDataField } from "./readFormDataField";

describe("readFormDataField", () => {
  test("returns the text of a field", () => {
    const form = new FormData();
    form.set("email", "ada@evie.test");

    expect(readFormDataField(form, "email")).toBe("ada@evie.test");
  });

  test("returns an empty string for a missing field", () => {
    expect(readFormDataField(new FormData(), "email")).toBe("");
  });

  test("returns an empty string for a file", () => {
    const form = new FormData();
    form.set("email", new Blob(["x"]), "x.txt");

    expect(readFormDataField(form, "email")).toBe("");
  });
});
