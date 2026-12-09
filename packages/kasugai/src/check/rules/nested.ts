import type { KasugaiRule } from "../rule.ts";

export const nested: KasugaiRule = {
  meta: {
    id: "nested",
    message:
      "Query, form and path inputs are flat, so a nested object never arrives. Flatten it into separate fields, or read the input from a JSON body.",
  },
  create: (context) => ({
    textField(field, at) {
      if (
        !context.acceptsText(field) &&
        context.kinds(field).includes("object")
      ) {
        context.report({ at });
      }
    },
  }),
};
