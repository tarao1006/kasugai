import type { JsonSchema } from "../../json-schema.ts";
import { markerOf, opaqueKinds } from "../helpers.ts";
import type { KasugaiRule, Report } from "../rule.ts";

const names: Record<string, string> = {
  date: "a Date",
  bigint: "a bigint",
  map: "a Map",
  set: "a Set",
  file: "a file",
  nan: "NaN",
  symbol: "a symbol",
  function: "a function",
  undefined: "undefined",
  custom: "a custom type",
  transform: "a transform",
};
const describe = (kind: string): string => {
  const type = kind.replace(/^coerce\./, "");
  return names[type] ?? type;
};

export const notJson: KasugaiRule = {
  meta: {
    id: "not-json",
    message: "JSON cannot carry {{type}}. Use a codec to a JSON type.",
  },
  create: (context) => ({
    json(root, at, direction, skip) {
      const reportable = (kind: string): boolean =>
        direction === "output" ||
        !(opaqueKinds.has(kind) || kind.startsWith("coerce."));
      const seen = new Set<string>();
      const walk = (s: JsonSchema, path: string): Report[] => {
        if (skip(path)) {
          return [];
        }
        const { schema, ref } = context.derefWithName(s);
        if (ref !== undefined) {
          if (seen.has(ref)) {
            return [];
          }
          seen.add(ref);
        }
        const marker = markerOf(schema);
        if (marker !== undefined) {
          return reportable(marker)
            ? [{ at: path, data: { type: describe(marker) } }]
            : [];
        }
        const found: Report[] = [];
        for (const [key, value] of Object.entries(schema.properties ?? {})) {
          found.push(...walk(value, `${path}.${key}`));
        }
        const extra = schema.additionalProperties;
        if (typeof extra === "object") {
          found.push(...walk(extra, `${path}.*`));
        }
        const items = schema.items;
        if (typeof items === "object" && !Array.isArray(items)) {
          found.push(...walk(items, `${path}[]`));
        }
        for (const [i, item] of (schema.prefixItems ?? []).entries()) {
          found.push(...walk(item, `${path}[${i}]`));
        }
        const union = (schema.anyOf ?? schema.oneOf)?.filter(
          (b) => context.deref(b).type !== "null",
        );
        const [only, ...others] = union ?? [];
        if (only !== undefined && others.length === 0) {
          found.push(...walk(only, path));
        } else if (union !== undefined) {
          const members = union.map((b, i) => walk(b, `${path}|${i}`));
          if (direction === "output" || members.every((m) => m.length > 0)) {
            found.push(...members.flat());
          }
        }
        for (const [i, item] of (schema.allOf ?? []).entries()) {
          found.push(...walk(item, `${path}&${i}`));
        }
        return found;
      };
      for (const found of walk(root, at)) {
        context.report(found);
      }
    },
  }),
};
