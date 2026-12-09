import { decodedKey } from "kasugai/internal";
import type { Schema } from "./ir.ts";

export type ToTsOptions = {
  fromText?: boolean;
};

const key = (name: string) =>
  /^[A-Za-z_$][\w$]*$/.test(name) ? name : JSON.stringify(name);
const parenthesize = (t: string) => (/ [|&] /.test(t) ? `(${t})` : t);
const union = (types: string[]) => {
  const unique = [...new Set(types)];
  const [only] = unique;
  return unique.length === 1 && only !== undefined
    ? only
    : unique.map(parenthesize).join(" | ");
};

const objectOr = (value: unknown): object =>
  typeof value === "object" && value !== null ? value : {};

const isSchema = (v: unknown): v is Schema =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const branchOf = (parent: Schema, branch: Schema | boolean): Schema | boolean =>
  typeof branch === "object" &&
  branch.type === undefined &&
  branch.$ref === undefined &&
  parent.type !== undefined
    ? {
        type: parent.type,
        ...(parent.format === undefined ? {} : { format: parent.format }),
        ...branch,
      }
    : branch;

export function jsonSchemaToTs(
  schema: Schema | boolean,
  indent = "",
  options: ToTsOptions = {},
): string {
  if (schema === true) {
    return "unknown";
  }
  if (schema === false) {
    return "never";
  }
  const decoded = schema[decodedKey];
  if (isSchema(decoded)) {
    const { [decodedKey]: _, ...wire } = schema;
    return options.fromText === true
      ? union([
          jsonSchemaToTs(wire, indent, options),
          jsonSchemaToTs(decoded, indent, options),
        ])
      : jsonSchemaToTs(wire, indent, options);
  }
  if (schema.$ref !== undefined) {
    const name = /^#\/components\/schemas\/([A-Za-z_$][\w$]*)$/.exec(
      schema.$ref,
    )?.[1];
    if (name === undefined) {
      throw new Error(`Unsupported $ref: ${schema.$ref}`);
    }
    return name;
  }
  if (schema.anyOf !== undefined) {
    return union(
      schema.anyOf.map((s) =>
        jsonSchemaToTs(branchOf(schema, s), indent, options),
      ),
    );
  }
  if (schema.oneOf !== undefined) {
    return union(
      schema.oneOf.map((s) =>
        jsonSchemaToTs(branchOf(schema, s), indent, options),
      ),
    );
  }
  if (schema.allOf !== undefined) {
    return schema.allOf
      .map((s) => parenthesize(jsonSchemaToTs(s, indent, options)))
      .join(" & ");
  }
  // NOTE: zod emits {"not": {}} for z.never().
  if (
    schema.not !== undefined &&
    Object.keys(schema).length === 1 &&
    JSON.stringify(schema.not) === "{}"
  ) {
    return "never";
  }
  if (schema.const !== undefined) {
    return JSON.stringify(schema.const);
  }
  if (schema.enum !== undefined) {
    return union(schema.enum.map((v) => JSON.stringify(v)));
  }
  if (Array.isArray(schema.type)) {
    return union(
      schema.type.map((type) =>
        jsonSchemaToTs({ ...schema, type }, indent, options),
      ),
    );
  }
  switch (schema.type) {
    case "string":
      return schema.format === "binary" ? "Blob" : "string";
    case "number":
    case "integer":
      return "number";
    case "boolean":
      return "boolean";
    case "null":
      return "null";
    case "array": {
      if (schema.prefixItems !== undefined) {
        const items = schema.prefixItems.map((s) =>
          jsonSchemaToTs(s, indent, options),
        );
        const rest =
          schema.items === undefined ||
          schema.items === false ||
          Array.isArray(schema.items)
            ? []
            : [`...${jsonSchemaToTs(schema.items, indent, options)}[]`];
        return `[${[...items, ...rest].join(", ")}]`;
      }
      const item =
        schema.items === undefined || Array.isArray(schema.items)
          ? "unknown"
          : jsonSchemaToTs(schema.items, indent, options);
      const list = `${parenthesize(item)}[]`;
      // NOTE: zod emits readOnly: true for .readonly().
      return schema.readOnly === true ? `readonly ${list}` : list;
    }
    case "object": {
      const inner = `${indent}  `;
      const required = new Set(schema.required ?? []);
      const lines = Object.entries(schema.properties ?? {}).map(
        ([name, value]) =>
          `${inner}${key(name)}${required.has(name) ? "" : "?"}: ${jsonSchemaToTs(value, inner, options)};`,
      );
      const extra = schema.additionalProperties;
      if (extra !== undefined && extra !== false) {
        const value = jsonSchemaToTs(extra, inner, options);
        if (lines.length === 0) {
          const keys =
            schema.propertyNames === undefined
              ? "string"
              : jsonSchemaToTs(
                  {
                    type: "string",
                    ...objectOr(schema.propertyNames),
                  },
                  inner,
                );
          return `Record<${keys}, ${value}>`;
        }
        lines.push(
          `${inner}[key: string]: ${value === "unknown" ? "unknown" : `${value} | ${[...new Set(Object.values(schema.properties ?? {}).map((v) => jsonSchemaToTs(v, inner, options)))].join(" | ")}`};`,
        );
      }
      return lines.length === 0
        ? "Record<string, never>"
        : `{\n${lines.join("\n")}\n${indent}}`;
    }
    case undefined:
      if (
        ![
          "properties",
          "items",
          "prefixItems",
          "additionalProperties",
          "enum",
          "const",
          "anyOf",
          "oneOf",
          "allOf",
          "not",
          "$ref",
        ].some((k) => k in schema)
      ) {
        return "unknown";
      }
  }
  throw new Error(
    `Cannot convert JSON Schema to a type: ${JSON.stringify(schema)}`,
  );
}
