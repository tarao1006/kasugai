import {
  body,
  marker,
  noBody,
  object,
  output,
  query,
  ref,
  ruleTester,
  schema,
} from "../../__tests__/rule-tester.ts";

ruleTester("not-json", {
  valid: [
    [
      "JSON types",
      body({
        type: "object",
        properties: { n: { type: "number" }, s: { type: "string" } },
      }),
    ],
    ["coerce in an input", body(marker("coerce.bigint"))],
    [
      "opaque types in an input",
      body({
        anyOf: [marker("custom"), marker("transform"), marker("undefined")],
      }),
    ],
    [
      "input union with a JSON member",
      body({ anyOf: [marker("date"), { type: "string" }] }),
    ],
    ["text input", query(marker("date"))],
    ["no body", { output: schema(noBody) }],
    [
      "$ref cycle",
      output(ref("Node"), {
        Node: {
          type: "object",
          properties: { children: { type: "array", items: ref("Node") } },
        },
      }),
    ],
  ],
  invalid: [
    ["input", body(marker("date")), ["input.x"]],
    ["output", output(marker("date")), ["output.x"]],
    [
      "array item",
      body({ type: "array", items: marker("bigint") }),
      ["input.x[]"],
    ],
    [
      "tuple item",
      body({ type: "array", prefixItems: [{ type: "string" }, marker("set")] }),
      ["input.x[1]"],
    ],
    [
      "record value",
      body({ type: "object", additionalProperties: marker("map") }),
      ["input.x.*"],
    ],
    [
      "allOf member",
      body({ allOf: [{ type: "object" }, object({ f: marker("file") })] }),
      ["input.x&1.f"],
    ],
    [
      "nullable",
      body({ anyOf: [marker("date"), { type: "null" }] }),
      ["input.x"],
    ],
    [
      "input union with no JSON member",
      body({ anyOf: [marker("date"), marker("bigint")] }),
      ["input.x|0", "input.x|1"],
    ],
    ["coerce in an output", output(marker("coerce.bigint")), ["output.x"]],
    ["opaque type in an output", output(marker("custom")), ["output.x"]],
    [
      "output union member",
      output({ anyOf: [{ type: "string" }, marker("date")] }),
      ["output.x|1"],
    ],
    [
      "shared $ref, once",
      {
        output: object({ a: ref("T"), b: ref("T") }),
        components: { T: object({ at: marker("date") }) },
      },
      ["output.a.at"],
    ],
    [
      "each status",
      {
        method: "post",
        output: { 200: object({ at: marker("date") }), 204: schema(noBody) },
      },
      ["output(200).at"],
    ],
    [
      "not the path parameter of a JSON body route",
      {
        file: "posts/[id]/update.ts",
        method: "put",
        input: object({ id: marker("date"), at: marker("date") }),
      },
      ["input.at"],
    ],
  ],
});
