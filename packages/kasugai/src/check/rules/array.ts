import type { KasugaiRule } from "../rule.ts";

export const array: KasugaiRule = {
  meta: {
    id: "array",
    message:
      "A key sent once arrives as a single value, not an array. Accept one value or an array, such as queryArray(item).",
  },
  create: (context) => ({
    textField(field, at) {
      if (
        !context.acceptsText(field) &&
        context.kinds(field).includes("array")
      ) {
        context.report({ at });
      }
    },
  }),
};
