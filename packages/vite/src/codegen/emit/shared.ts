import type { ApiIR, Operation } from "../ir.ts";

export const pascal = (s: string): string =>
  s.charAt(0).toUpperCase() + s.slice(1);

export type Tree = Map<string, string | Tree>;

export const insert = (
  tree: Tree,
  [head, ...rest]: string[],
  value: string,
): void => {
  if (head === undefined) {
    throw new Error("insert: empty path");
  }
  if (rest.length === 0) {
    tree.set(head, value);
    return;
  }
  const found = tree.get(head);
  const child: Tree = typeof found === "object" ? found : new Map();
  tree.set(head, child);
  insert(child, rest, value);
};

export const render = (tree: Tree): string =>
  `{ ${[...tree].map(([k, v]) => `${k}: ${typeof v === "string" ? v : render(v)}`).join(", ")} }`;

export const scopeNames = (ir: ApiIR): string[] => [
  ...new Set(ir.operations.flatMap((o) => o.queryKeyPrefix)),
];

export const scopeType = (names: string[]): string =>
  names.length === 0
    ? ""
    : `\nexport type QueryScope = { ${names.map((n) => `${JSON.stringify(n)}: string`).join("; ")} };\n`;

export const scopeParam = (names: string[]): string =>
  names.length === 0 ? "" : ", scope: QueryScope";

export const keyHead = (prefix: string[]): string =>
  prefix.map((n) => `scope[${JSON.stringify(n)}], `).join("");

export const pageInputType = (
  op: Operation,
  inputType: string,
  cursor: string,
): string => {
  const others = Object.keys(op.input.properties ?? {}).filter(
    (k) => k !== cursor,
  );
  return others.length === 0
    ? "Record<string, never>"
    : `Omit<${inputType}, ${JSON.stringify(cursor)}>`;
};
