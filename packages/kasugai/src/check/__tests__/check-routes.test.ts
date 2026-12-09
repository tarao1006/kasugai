import { describe, expect, it } from "vitest";
import { marker, output, query, run } from "./rule-tester.ts";

describe("checkRoutes", () => {
  it("reports every rule a field breaks, one issue per rule", () => {
    expect(
      run(
        query({
          anyOf: [{ type: "integer" }, { type: "object" }, { type: "array" }],
        }),
      ).map((i) => i.rule),
    ).toStrictEqual(["not-string", "array", "nested"]);
  });

  it("uses the level for every rule, and rules override it", () => {
    const c = query({ anyOf: [{ type: "integer" }, { type: "object" }] });
    expect(run(c, { level: "warn" }).map((i) => i.severity)).toStrictEqual([
      "warn",
      "warn",
    ]);
    expect(
      run(c, { rules: { nested: "warn" } }).map(
        (i) => `${i.rule}:${i.severity}`,
      ),
    ).toStrictEqual(["not-string:error", "nested:warn"]);
    expect(
      run(c, { rules: { nested: "off" } }).map((i) => i.rule),
    ).toStrictEqual(["not-string"]);
  });

  it("names the types it found in the message", () => {
    const [notString] = run(
      query({ anyOf: [{ type: "number" }, { type: "null" }] }),
    );
    expect(notString?.message).toMatch(
      /this field accepts number or null, never a string/,
    );
    const [notJson] = run(output(marker("coerce.bigint")));
    expect(notJson?.message).toMatch(/^JSON cannot carry a bigint\./);
  });

  it("fills the message and links the rule's documentation", () => {
    const [found] = run({ file: "posts/[slug]/get.ts" });
    expect(found?.message).toMatch(/^The path parameter slug is not a field/);
    expect(found?.message).toMatch(/schema-checks#path-param$/);
    expect(found?.file).toBe("posts/[slug]/get.ts");
  });
});
