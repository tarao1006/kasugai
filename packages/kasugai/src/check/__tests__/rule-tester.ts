import { describe, expect, it } from "vitest";
import type { SchemaAdapter } from "../../adapter.ts";
import {
  type JsonSchema,
  refPrefix,
  unrepresentableKey,
} from "../../json-schema.ts";
import type { AnyRoute, InputFrom } from "../../route.ts";
import type { RouteEntry } from "../../table.ts";
import {
  type CheckOptions,
  checkRoutes,
  type RouteIssue,
} from "../check-routes.ts";
import type { RuleId } from "../rule.ts";
import { rules } from "../rules/index.ts";

export const noBody = { "x-test-no-body": true };

export const jsonAdapter = (
  components: Record<string, JsonSchema> = {},
): SchemaAdapter => ({
  vendor: "json",
  convert: (roots) => ({
    roots: Object.fromEntries(
      roots.map(({ key, schema }) => {
        const { "~standard": _, ...json } = schema as JsonSchema;
        return [key, "x-test-no-body" in json ? null : json];
      }),
    ),
    components,
    unrepresentable: {},
  }),
});

export const schema = (json: JsonSchema): JsonSchema => ({
  ...json,
  "~standard": {},
});

export type RouteSpec = {
  file?: string;
  method?: AnyRoute["method"];
  inputFrom?: InputFrom;
  input?: JsonSchema;
  output?: JsonSchema | Record<number, JsonSchema>;
};

export const entryOf = ({
  file = "r.ts",
  method = "get",
  inputFrom,
  input = schema({ type: "object", properties: {} }),
  output = schema({ type: "object", properties: {} }),
}: RouteSpec): RouteEntry => ({
  file,
  segments: file.replace(/\.ts$/, "").split("/"),
  route: { method, inputFrom, input, output } as unknown as AnyRoute,
});

export const object = (properties: Record<string, JsonSchema>): JsonSchema =>
  schema({ type: "object", properties });
export const marker = (kind: string): JsonSchema => ({
  [unrepresentableKey]: kind,
});
export const ref = (name: string): JsonSchema => ({
  $ref: `${refPrefix}${name}`,
});

export type Case = RouteSpec & { components?: Record<string, JsonSchema> };
export const run = (
  { components, ...spec }: Case,
  options: CheckOptions = {},
): RouteIssue[] =>
  checkRoutes([entryOf(spec)], jsonAdapter(components), options);

export const query = (
  field: JsonSchema,
  components?: Record<string, JsonSchema>,
): Case => ({
  input: object({ x: field }),
  components,
});
export const form = (field: JsonSchema): Case => ({
  method: "post",
  inputFrom: "form",
  input: object({ x: field }),
});
export const body = (
  field: JsonSchema,
  components?: Record<string, JsonSchema>,
): Case => ({
  method: "post",
  input: object({ x: field }),
  components,
});
export const output = (
  field: JsonSchema,
  components?: Record<string, JsonSchema>,
): Case => ({
  output: object({ x: field }),
  components,
});

export const ruleTester = (
  id: RuleId,
  cases: {
    valid: [label: string, Case][];
    invalid: [label: string, Case, paths: string[]][];
  },
): void => {
  const only = Object.fromEntries(
    rules.map((r) => [r.meta.id, r.meta.id === id ? "error" : "off"]),
  );
  const paths = (c: Case) => run(c, { rules: only }).map((i) => i.path);
  describe(`rule ${id}`, () => {
    it.each(cases.valid)("valid: %s", (_, c) => {
      expect(paths(c)).toStrictEqual([]);
    });
    it.each(cases.invalid)("invalid: %s", (_, c, expected) => {
      expect(paths(c)).toStrictEqual(expected);
    });
  });
};
