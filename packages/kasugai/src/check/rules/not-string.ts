import type { JsonSchema } from "../../json-schema.ts";
import { typesOf } from "../helpers.ts";
import type { KasugaiRule } from "../rule.ts";

const describe = (kinds: string[]): string =>
  kinds.length === 0
    ? "an unknown type"
    : kinds.map((k) => k.replace(/^coerce\./, "")).join(" or ");

export const notString: KasugaiRule = {
  meta: {
    id: "not-string",
    message:
      'Query, form and path inputs arrive as text, and this field accepts {{types}}, never a string. Accept a string, or a codec from a string. If the schema converts text itself, declare type "string" in its JSON Schema.',
  },
  create: (context) => ({
    textField(field, at) {
      if (context.acceptsText(field)) {
        const items = context
          .branches(field)
          .filter((b) => typesOf(b).includes("array"))
          .map((b) => b.items)
          .find(
            (i): i is JsonSchema =>
              typeof i === "object" &&
              !Array.isArray(i) &&
              !context.acceptsText(i),
          );
        if (items !== undefined) {
          context.report({
            at: `${at}[]`,
            data: { types: describe(context.kinds(items)) },
          });
        }
        return;
      }
      const kinds = context.kinds(field);
      const scalars = kinds.filter((k) => k !== "array" && k !== "object");
      if (
        scalars.some((k) => k !== "null") ||
        kinds.every((k) => k === "null")
      ) {
        context.report({ at, data: { types: describe(scalars) } });
      }
    },
  }),
};
