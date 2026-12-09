import {
  type JsonSchema,
  refPrefix,
  unrepresentableKey,
} from "../json-schema.ts";

export const opaqueKinds: ReadonlySet<string> = new Set([
  "custom",
  "transform",
  "undefined",
]);
const textKinds: ReadonlySet<string> = new Set([...opaqueKinds, "file"]);

export const typesOf = (s: JsonSchema): string[] =>
  s.type === undefined ? [] : [s.type].flat();

export const markerOf = (s: JsonSchema): string | undefined => {
  const marker = s[unrepresentableKey];
  return typeof marker === "string" ? marker : undefined;
};

export type Helpers = {
  deref: (s: JsonSchema) => JsonSchema;
  derefWithName: (s: JsonSchema) => { schema: JsonSchema; ref?: string };
  branches: (s: JsonSchema) => JsonSchema[];
  acceptsText: (s: JsonSchema) => boolean;
  kinds: (s: JsonSchema) => string[];
  fields: (root: JsonSchema | null) => Map<string, JsonSchema>;
};

const valueKind = (v: unknown): string => (v === null ? "null" : typeof v);

export function createHelpers(components: Record<string, JsonSchema>): Helpers {
  const derefWithName = (
    s: JsonSchema,
  ): { schema: JsonSchema; ref?: string } => {
    const ref = s.$ref;
    if (ref === undefined || !ref.startsWith(refPrefix)) {
      return { schema: s };
    }
    const name = ref.slice(refPrefix.length);
    const target = components[name];
    return target === undefined
      ? { schema: {} }
      : { schema: target, ref: name };
  };
  const deref = (s: JsonSchema): JsonSchema => derefWithName(s).schema;

  const branches = (s: JsonSchema, seen = new Set<string>()): JsonSchema[] => {
    const { schema, ref } = derefWithName(s);
    if (ref !== undefined) {
      if (seen.has(ref)) {
        return [];
      }
      seen.add(ref);
    }
    const union = schema.anyOf ?? schema.oneOf;
    return union === undefined
      ? [schema]
      : union.flatMap((b) => branches(b, seen));
  };

  const textByRef = new Map<string, boolean>();
  const acceptsTextOf = (schema: JsonSchema): boolean => {
    const marker = markerOf(schema);
    if (marker !== undefined) {
      return textKinds.has(marker);
    }
    const union = schema.anyOf ?? schema.oneOf;
    if (union !== undefined) {
      return union.some((b) => acceptsText(b));
    }
    if (schema.allOf !== undefined) {
      return schema.allOf.every((b) => acceptsText(b));
    }
    if ("const" in schema) {
      return typeof schema.const === "string";
    }
    if (schema.enum !== undefined) {
      return schema.enum.some((v) => typeof v === "string");
    }
    const types = typesOf(schema);
    return types.length === 0 || types.includes("string");
  };
  const acceptsText = (s: JsonSchema): boolean => {
    const { schema, ref } = derefWithName(s);
    if (ref === undefined) {
      return acceptsTextOf(schema);
    }
    const known = textByRef.get(ref);
    if (known !== undefined) {
      return known;
    }
    textByRef.set(ref, true);
    const result = acceptsTextOf(schema);
    textByRef.set(ref, result);
    return result;
  };

  const kinds = (s: JsonSchema): string[] => [
    ...new Set(
      branches(s).flatMap((b) => {
        const marker = markerOf(b);
        if (marker !== undefined) {
          return [marker];
        }
        const types = typesOf(b);
        if (types.length > 0) {
          return types;
        }
        if ("const" in b) {
          return [valueKind(b.const)];
        }
        return (b.enum ?? []).map(valueKind);
      }),
    ),
  ];

  const fields = (root: JsonSchema | null): Map<string, JsonSchema> => {
    const out = new Map<string, JsonSchema>();
    const seen = new Set<string>();
    const collect = (s: JsonSchema) => {
      const { schema, ref } = derefWithName(s);
      if (ref !== undefined) {
        if (seen.has(ref)) {
          return;
        }
        seen.add(ref);
      }
      for (const [key, value] of Object.entries(schema.properties ?? {})) {
        if (!out.has(key)) {
          out.set(key, value);
        }
      }
      const extra = schema.additionalProperties;
      if (typeof extra === "object" && !out.has("*")) {
        out.set("*", extra);
      }
      for (const b of [
        ...(schema.anyOf ?? []),
        ...(schema.oneOf ?? []),
        ...(schema.allOf ?? []),
      ]) {
        collect(b);
      }
    };
    if (root !== null) {
      collect(root);
    }
    return out;
  };

  return { deref, derefWithName, branches, acceptsText, kinds, fields };
}
