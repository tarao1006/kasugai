import {
  body,
  form,
  marker,
  object,
  query,
  ref,
  ruleTester,
  schema,
} from "../../__tests__/rule-tester.ts";

ruleTester("not-string", {
  valid: [
    ["string", query({ type: "string" })],
    ["string or null", query({ type: ["string", "null"] })],
    ["no type", query({})],
    ["only a pattern", query({ pattern: "^a" })],
    ["string const", query({ const: "a" })],
    ["enum with a string", query({ enum: ["a", 1] })],
    [
      "union with a string",
      query({ anyOf: [{ type: "number" }, { type: "string" }] }),
    ],
    [
      "allOf of strings",
      query({ allOf: [{ type: "string" }, { minLength: 1 }] }),
    ],
    ["opaque types", query({ anyOf: [marker("custom"), marker("transform")] })],
    ["undefined", query(marker("undefined"))],
    ["file in a form", form(marker("file"))],
    ["array of strings", query({ type: "array", items: { type: "string" } })],
    ["object", query({ type: "object" })],
    ["nullable array", query({ anyOf: [{ type: "array" }, { type: "null" }] })],
    [
      "$ref cycle with a string",
      query(ref("Loop"), {
        Loop: { anyOf: [ref("Loop"), { type: "string" }] },
      }),
    ],
    ["JSON body", body({ type: "number" })],
  ],
  invalid: [
    ["number", query({ type: "number" }), ["input.x"]],
    ["integer", query({ type: "integer" }), ["input.x"]],
    ["boolean", query({ type: "boolean" }), ["input.x"]],
    ["number const", query({ type: "number", const: 1 }), ["input.x"]],
    ["number enum", query({ enum: [1, 2] }), ["input.x"]],
    [
      "nullable number",
      query({ anyOf: [{ type: "number" }, { type: "null" }] }),
      ["input.x"],
    ],
    ["null", query({ type: "null" }), ["input.x"]],
    ["unrepresentable type", query(marker("date")), ["input.x"]],
    [
      "number or object",
      query({ anyOf: [{ type: "integer" }, { type: "object" }] }),
      ["input.x"],
    ],
    [
      "$ref to a number",
      query(ref("N"), { N: { type: "number" } }),
      ["input.x"],
    ],
    ["form", form({ type: "number" }), ["input.x"]],
    [
      "delete route",
      { method: "delete", input: object({ x: { type: "number" } }) },
      ["input.x"],
    ],
    [
      "repeated key of numbers",
      query({
        anyOf: [
          { type: "string" },
          { type: "array", items: { type: "number" } },
        ],
      }),
      ["input.x[]"],
    ],
    [
      "fields through a union, an allOf and $ref at the root",
      {
        input: schema({
          anyOf: [
            { type: "object", properties: { a: { type: "number" } } },
            {
              allOf: [
                ref("B"),
                { type: "object", properties: { c: { type: "string" } } },
              ],
            },
          ],
        }),
        components: {
          B: { type: "object", properties: { b: { type: "boolean" } } },
        },
      },
      ["input.a", "input.b"],
    ],
    [
      "path parameter in a JSON body route",
      {
        file: "posts/[id]/update.ts",
        method: "put",
        input: object({ id: { type: "number" } }),
      },
      ["input.id"],
    ],
  ],
});
