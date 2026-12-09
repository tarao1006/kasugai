import {
  type Converted,
  decodedKey,
  refPrefix,
  type Schema,
  type SchemaAdapter,
  unrepresentableKey,
} from "kasugai/internal";
import { z } from "zod";

const asInteger = new Set(["bigint"]);
const unrepresentableTypes = new Set([
  "date",
  "symbol",
  "undefined",
  "map",
  "set",
  "function",
  "nan",
  "custom",
  "transform",
]);

const opPrefix = "__op_";

const withoutVoid = (schema: z.core.$ZodType): z.core.$ZodType | null => {
  if (schema instanceof z.ZodVoid) {
    return null;
  }
  if (schema instanceof z.ZodUnion) {
    const rest = schema.options.filter((o) => !(o instanceof z.ZodVoid));
    if (rest.length !== schema.options.length) {
      const [first, second, ...others] = rest;
      if (first === undefined) {
        return null;
      }
      if (second === undefined) {
        return first;
      }
      return z.union([first, second, ...others]);
    }
  }
  return schema;
};

const idOf = (schema: z.core.$ZodType): string | undefined =>
  z.globalRegistry.get(schema)?.id;

const isSchema = (v: unknown): v is Schema =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function parseSchema(text: string): Schema {
  const v: unknown = JSON.parse(text);
  if (!isSchema(v)) {
    throw new TypeError("Not a JSON Schema");
  }
  return v;
}

function must<T>(v: T | undefined, name: string): T {
  if (v === undefined) {
    throw new Error(`Missing schema ${name}`);
  }
  return v;
}

function toZod(schema: unknown): z.core.$ZodType {
  if (!(schema instanceof z.core.$ZodType)) {
    throw new TypeError("Not a zod schema");
  }
  return schema;
}

function namedSchemas(): Map<string, z.core.$ZodType> {
  const idmap: unknown = Reflect.get(z.globalRegistry, "_idmap");
  const named = new Map<string, z.core.$ZodType>();
  if (idmap instanceof Map) {
    for (const [id, schema] of idmap) {
      if (typeof id === "string" && schema instanceof z.core.$ZodType) {
        named.set(id, schema);
      }
    }
  }
  return named;
}

const sendsAsText = new Set(["number", "integer", "boolean"]);

function decodedOf(schema: z.core.$ZodType): Schema | undefined {
  const def = schema._zod.def;
  if (
    !(def instanceof Object) ||
    def.type !== "pipe" ||
    !("reverseTransform" in def) ||
    typeof def.reverseTransform !== "function" ||
    !("out" in def) ||
    !(def.out instanceof z.core.$ZodType)
  ) {
    return undefined;
  }
  const out = z.toJSONSchema(def.out, { io: "output", unrepresentable: "any" });
  return typeof out.type === "string" && sendsAsText.has(out.type)
    ? { type: out.type }
    : undefined;
}

function convert(
  roots: { key: string; schema: unknown; role: "input" | "output" }[],
): Converted {
  const registry = z.registry<{ id: string }>();
  for (const [id, schema] of namedSchemas()) {
    registry.add(schema, { id });
  }
  const slots = roots.map(({ key, schema, role }) => {
    const s = role === "output" ? withoutVoid(toZod(schema)) : toZod(schema);
    if (s === null) {
      return { key, id: null };
    }
    const id = idOf(s);
    if (id !== undefined) {
      return { key, id };
    }
    registry.add(s, { id: `${opPrefix}${key}` });
    return { key, id: `${opPrefix}${key}` };
  });
  const unrepresentable: Record<string, number> = {};
  const converted = z.toJSONSchema(registry, {
    io: "input",
    unrepresentable: "any",
    uri: (id) => `${refPrefix}${id}`,
    override: ({ zodSchema, jsonSchema }) => {
      const decoded = decodedOf(zodSchema);
      if (decoded !== undefined) {
        jsonSchema[decodedKey] = decoded;
      }
      const def = zodSchema._zod.def;
      const type = def.type;
      const kind =
        "coerce" in def && def.coerce === true ? `coerce.${type}` : type;
      if (asInteger.has(type)) {
        jsonSchema.type = "integer";
        jsonSchema.format = "int64";
        jsonSchema[unrepresentableKey] = kind;
      } else if (unrepresentableTypes.has(type)) {
        unrepresentable[type] = (unrepresentable[type] ?? 0) + 1;
        jsonSchema[unrepresentableKey] = kind;
      } else if (type === "file") {
        jsonSchema[unrepresentableKey] = kind;
      }
    },
  });
  const all: Record<string, Schema> = {};
  for (const [id, schema] of Object.entries(converted.schemas)) {
    if (isSchema(schema)) {
      all[id] = schema;
    }
  }
  // NOTE: zod puts $defs inside an unnamed schema with a cycle. A cycle shared by several schemas goes to the $defs of __shared and is referenced as "__shared#/$defs/<name>".
  const sharedRef = new RegExp(
    `"${refPrefix.replaceAll("/", "\\/")}__shared#\\/\\$defs\\/([^"]+)"`,
    "g",
  );
  for (const [id, schema] of Object.entries(all)) {
    all[id] = parseSchema(
      JSON.stringify(schema).replace(
        sharedRef,
        (_, n: string) => `"${refPrefix}Shared_${n}"`,
      ),
    );
  }
  const shared = all.__shared;
  if (shared !== undefined) {
    delete all.__shared;
    for (const [name, def] of Object.entries(shared.$defs ?? {})) {
      all[`Shared_${name}`] = parseSchema(
        JSON.stringify(def).replace(
          /"#\/\$defs\/([^"]+)"/g,
          (_, n: string) => `"${refPrefix}Shared_${n}"`,
        ),
      );
    }
  }
  for (const [id, schema] of Object.entries(all)) {
    const defs = schema.$defs;
    if (defs === undefined) {
      continue;
    }
    delete schema.$defs;
    const local = (name: string) =>
      `${id.startsWith(opPrefix) ? "Op" + id.slice(opPrefix.length) : id}_${name}`;
    const rewrite = (v: Schema) =>
      parseSchema(
        JSON.stringify(v).replace(
          /"#\/\$defs\/([^"]+)"/g,
          (_, n: string) => `"${refPrefix}${local(n)}"`,
        ),
      );
    all[id] = rewrite(schema);
    for (const [name, def] of Object.entries(defs)) {
      all[local(name)] = rewrite(def);
    }
  }
  const components: Record<string, Schema> = {};
  for (const [id, schema] of Object.entries(all)) {
    delete schema.$schema;
    delete schema.id;
    delete schema.$id;
    if (!id.startsWith(opPrefix)) {
      components[id] = schema;
    }
  }
  const opRef = new RegExp(
    `"${refPrefix.replaceAll("/", "\\/")}${opPrefix}([^"]+)"`,
    "g",
  );
  const selfRef = new Set<string>();
  const fixRefs = (v: Schema): Schema => {
    const text = JSON.stringify(v);
    if (!text.includes(`${refPrefix}${opPrefix}`)) {
      return v;
    }
    return parseSchema(
      text.replace(
        opRef,
        (_, k: string) => (selfRef.add(k), `"${refPrefix}Op${k}"`),
      ),
    );
  };
  for (const [id, schema] of Object.entries(all)) {
    all[id] = fixRefs(schema);
  }
  for (const id of Object.keys(components)) {
    components[id] = must(all[id], id);
  }
  for (const k of selfRef) {
    components[`Op${k}`] = must(all[`${opPrefix}${k}`], k);
  }
  const out: Record<string, Schema | null> = {};
  for (const { key, id } of slots) {
    if (id === null) {
      out[key] = null;
    } else if (!id.startsWith(opPrefix)) {
      out[key] = { $ref: `${refPrefix}${id}` };
    } else if (selfRef.has(id.slice(opPrefix.length))) {
      out[key] = { $ref: `${refPrefix}Op${id.slice(opPrefix.length)}` };
    } else {
      out[key] = must(all[id], id);
    }
  }
  return { roots: out, components, unrepresentable };
}

export const zodAdapter: SchemaAdapter = { vendor: "zod", convert };
