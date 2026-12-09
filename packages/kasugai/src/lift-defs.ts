import { refPrefix, type Schema } from "./json-schema.ts";

const defRef = /^#\/\$defs\/(.+)$/;
const maps = new Set([
  "properties",
  "patternProperties",
  "$defs",
  "definitions",
  "dependentSchemas",
]);
const values = new Set(["enum", "const", "default", "examples"]);

const defKey = (ref: unknown): string | undefined =>
  typeof ref === "string" ? defRef.exec(ref)?.[1] : undefined;

const isSchema = (v: unknown): v is Schema =>
  typeof v === "object" && v !== null;

const must = <K, V>(map: ReadonlyMap<K, V>, key: K): V => {
  const value = map.get(key);
  if (value === undefined) {
    throw new Error(`Missing ${String(key)}`);
  }
  return value;
};

export function liftDefs(
  doc: Schema,
  nameOf: (key: string, def: Schema) => string | undefined,
): { props: Record<string, Schema>; components: Record<string, Schema> } {
  const defs = doc.$defs ?? {};
  const defOf = (key: string): Schema => {
    const def = defs[key];
    if (def === undefined) {
      throw new Error(`Missing ${key} in $defs`);
    }
    return def;
  };
  const rootKey = defKey(doc.$ref);
  const root: Schema = rootKey === undefined ? doc : defOf(rootKey);
  const refsOf = (s: unknown, out: Set<string>): Set<string> => {
    if (Array.isArray(s)) {
      for (const v of s) {
        refsOf(v, out);
      }
    } else if (s !== null && typeof s === "object") {
      for (const [k, v] of Object.entries(s)) {
        const key = k === "$ref" ? defKey(v) : undefined;
        if (key !== undefined) {
          out.add(key);
        } else {
          refsOf(v, out);
        }
      }
    }
    return out;
  };
  const graph = new Map(
    Object.entries(defs).map(([k, d]) => [k, refsOf(d, new Set())]),
  );
  const names = new Map<string, string>();
  for (const [k, d] of Object.entries(defs)) {
    const name = nameOf(k, d) ?? (typeof d.id === "string" ? d.id : undefined);
    if (name !== undefined) {
      names.set(k, name);
    }
  }
  const anon = new Set<string>();
  for (const objectsOnly of [true, false]) {
    for (const k of cyclicNodes(graph, (n) => !names.has(n) && !anon.has(n))) {
      if (!objectsOnly || defs[k]?.type === "object") {
        anon.add(k);
      }
    }
  }
  const anonBySig = new Map([...anon].map((k) => [JSON.stringify(defs[k]), k]));
  const components: Record<string, Schema> = {};
  const rawSeen = new Map<string, Set<string>>();
  const normalized = (s: Schema): Schema => {
    current.depth += 1;
    try {
      return walk(s);
    } finally {
      current.depth -= 1;
    }
  };
  const lift = (name: string, s: Schema): Schema => {
    const { id: _, ...raw } = s as Schema & { id?: unknown };
    const sig = JSON.stringify(raw);
    const seen = rawSeen.get(name);
    if (seen === undefined) {
      rawSeen.set(name, new Set([sig]));
      components[name] = normalized(raw);
    } else if (!seen.has(sig)) {
      if (
        JSON.stringify(normalized(raw)) !== JSON.stringify(components[name])
      ) {
        throw new Error(
          `Two different schemas share the name "${name}". Give them different names`,
        );
      }
      seen.add(sig);
    }
    return { $ref: `${refPrefix}${name}` };
  };
  let current = { key: "", depth: 0, count: 0 };
  const anonName = (k: string): string => {
    const name =
      current.depth === 0
        ? `Op${current.key}`
        : `Op${current.key}_${(current.count += 1)}`;
    names.set(k, name);
    return name;
  };
  function schema(s: Schema): Schema {
    if (typeof s !== "object" || s === null) {
      return s;
    }
    const key = defKey(s.$ref);
    if (key !== undefined) {
      const name =
        names.get(key) ?? (anon.has(key) ? anonName(key) : undefined);
      if (name !== undefined) {
        return lift(name, defOf(key));
      }
      // NOTE: arktype puts every node in $defs when there is a cycle. $defs with no name and no cycle are inlined where they are referenced.
      current.depth += 1;
      const inlined = schema(defOf(key));
      current.depth -= 1;
      return inlined;
    }
    // NOTE: valibot inlines the first level of recursion and references $defs from the second. Identical schemas are unified into one reference.
    if (anonBySig.size > 0 && s.type === "object") {
      const same = anonBySig.get(JSON.stringify(s));
      if (same !== undefined) {
        return schema({ $ref: `#/$defs/${same}` });
      }
    }
    current.depth += 1;
    try {
      return walk(s);
    } finally {
      current.depth -= 1;
    }
  }
  function walk(s: Schema): Schema {
    if (typeof s.id === "string" && s !== root) {
      return lift(s.id, s);
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(s)) {
      if (k === "$schema" || k === "$defs") {
        continue;
      }
      if (values.has(k)) {
        out[k] = v;
      } else if (maps.has(k) && isSchema(v)) {
        out[k] = Object.fromEntries(
          Object.entries(v).map(([n, x]) => [n, isSchema(x) ? schema(x) : x]),
        );
      } else if (Array.isArray(v)) {
        out[k] = v.map((x: unknown) => (isSchema(x) ? schema(x) : x));
      } else if (isSchema(v)) {
        out[k] = schema(v);
      } else {
        out[k] = v;
      }
    }
    return out;
  }
  for (const [k, name] of Array.from(names)) {
    current = { key: name, depth: 1, count: 0 };
    lift(name, defOf(k));
  }
  const props: Record<string, Schema> = {};
  for (const [k, v] of Object.entries(root.properties ?? {})) {
    current = { key: k, depth: 0, count: 0 };
    props[k] = schema(v);
  }
  return { props, components };
}

function cyclicNodes(
  graph: Map<string, Set<string>>,
  pick: (k: string) => boolean,
): string[] {
  const out: string[] = [];
  let index = 0;
  const idx = new Map<string, number>(),
    low = new Map<string, number>(),
    stack: string[] = [],
    on = new Set<string>();
  const visit = (v: string) => {
    idx.set(v, index);
    low.set(v, index);
    index += 1;
    stack.push(v);
    on.add(v);
    for (const w of graph.get(v) ?? []) {
      if (!pick(w)) {
        continue;
      }
      if (!idx.has(w)) {
        visit(w);
        low.set(v, Math.min(must(low, v), must(low, w)));
      } else if (on.has(w)) {
        low.set(v, Math.min(must(low, v), must(idx, w)));
      }
    }
    if (low.get(v) === idx.get(v)) {
      const scc: string[] = [];
      for (let w = stack.pop(); w !== undefined; w = stack.pop()) {
        on.delete(w);
        scc.push(w);
        if (w === v) {
          break;
        }
      }
      if (scc.length > 1 || graph.get(v)?.has(v) === true) {
        out.push(...scc);
      }
    }
  };
  for (const k of graph.keys()) {
    if (pick(k) && !idx.has(k)) {
      visit(k);
    }
  }
  return out;
}
