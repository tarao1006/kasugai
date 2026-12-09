import {
  body,
  object,
  query,
  ref,
  ruleTester,
  schema,
} from "../../__tests__/rule-tester.ts";

ruleTester("nested", {
  valid: [
    ["string", query({ type: "string" })],
    [
      "string or object",
      query({ anyOf: [{ type: "string" }, { type: "object" }] }),
    ],
    [
      "root union of objects",
      {
        input: schema({
          anyOf: [
            object({ a: { type: "string" } }),
            object({ b: { type: "string" } }),
          ],
        }),
      },
    ],
    ["JSON body", body(object({ a: { type: "string" } }))],
  ],
  invalid: [
    [
      "object",
      query({ type: "object", properties: { a: { type: "string" } } }),
      ["input.x"],
    ],
    [
      "record",
      query({ type: "object", additionalProperties: { type: "string" } }),
      ["input.x"],
    ],
    [
      "number or object",
      query({ anyOf: [{ type: "integer" }, { type: "object" }] }),
      ["input.x"],
    ],
    [
      "$ref to an object",
      query(ref("O"), { O: { type: "object" } }),
      ["input.x"],
    ],
  ],
});
