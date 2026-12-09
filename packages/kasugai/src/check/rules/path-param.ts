import type { KasugaiRule } from "../rule.ts";

export const pathParam: KasugaiRule = {
  meta: {
    id: "path-param",
    message:
      "The path parameter {{key}} is not a field of the input schema. Add {{key}} to the input schema.",
  },
  create: (context) => ({
    pathParam(key, field, at) {
      if (field === undefined) {
        context.report({ at, data: { key } });
      }
    },
  }),
};
