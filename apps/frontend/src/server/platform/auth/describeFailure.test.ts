import { describe, expect, test } from "bun:test";
import { describeFailure } from "./describeFailure";

describe("describeFailure", () => {
  test("names each error in the cause chain with its code", () => {
    const connect = Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
    const query = new Error("Failed query: … params: secret-token", { cause: connect });
    query.name = "DrizzleQueryError";

    expect(describeFailure(query)).toBe("DrizzleQueryError > Error (ECONNREFUSED)");
  });

  test("keeps the messages out", () => {
    expect(describeFailure(new Error("params: secret-token"))).not.toContain("secret-token");
  });

  test("names the type of a failure that isn't an Error", () => {
    expect(describeFailure("secret-token")).toBe("string");
  });
});
