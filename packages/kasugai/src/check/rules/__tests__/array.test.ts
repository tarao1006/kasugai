import {
  form,
  marker,
  query,
  ruleTester,
} from "../../__tests__/rule-tester.ts";

ruleTester("array", {
  valid: [
    [
      "one value or an array",
      query({
        anyOf: [
          { type: "string" },
          { type: "array", items: { type: "string" } },
        ],
      }),
    ],
    ["string", query({ type: "string" })],
    ["number", query({ type: "number" })],
  ],
  invalid: [
    ["array", query({ type: "array", items: { type: "string" } }), ["input.x"]],
    [
      "nullable array",
      query({ anyOf: [{ type: "array" }, { type: "null" }] }),
      ["input.x"],
    ],
    ["form", form({ type: "array", items: marker("file") }), ["input.x"]],
  ],
});
