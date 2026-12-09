import { object, ruleTester } from "../../__tests__/rule-tester.ts";

ruleTester("path-param", {
  valid: [
    [
      "present",
      { file: "posts/[id]/get.ts", input: object({ id: { type: "string" } }) },
    ],
    ["no parameters", {}],
  ],
  invalid: [["missing", { file: "posts/[slug]/get.ts" }, ["input.slug"]]],
});
