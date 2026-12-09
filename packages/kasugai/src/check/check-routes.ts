import type { SchemaAdapter } from "../adapter.ts";
import type { JsonSchema } from "../json-schema.ts";
import { inputFromOf, isStatusOutputs, type OutputSpec } from "../route.ts";
import { pathParamsOf, type RouteEntry } from "../table.ts";
import { createHelpers } from "./helpers.ts";
import { docsUrl, type Issue, type RuleLevels, type Visitors } from "./rule.ts";
import { rules as allRules } from "./rules/index.ts";

export type Severity = "error" | "warn";
export type RouteIssue = Issue & { file: string; severity: Severity };
export type CheckOptions = {
  level?: Severity;
  rules?: RuleLevels;
};

const outputsOf = (
  output: OutputSpec,
): { schema: unknown; status: string | undefined }[] =>
  isStatusOutputs(output)
    ? Object.entries(output).map(([status, schema]) => ({ schema, status }))
    : [{ schema: output, status: undefined }];

const fill = (message: string, data: Record<string, string> = {}): string =>
  message.replaceAll(/\{\{(\w+)\}\}/g, (_, name: string) => data[name] ?? "");

const isUnder = (path: string, at: string): boolean =>
  path === at || (path.startsWith(at) && !/[\w$]/.test(path.charAt(at.length)));

export function checkRoutes(
  table: RouteEntry[],
  adapter: SchemaAdapter,
  options: CheckOptions = {},
): RouteIssue[] {
  const level = options.level ?? "error";
  const active = allRules.flatMap((rule) => {
    const severity = options.rules?.[rule.meta.id] ?? level;
    return severity === "off" ? [] : [{ rule, severity }];
  });
  if (active.length === 0) {
    return [];
  }
  const { roots, components } = adapter.convert(
    table.flatMap(({ route }, i) => [
      { key: `${i}_in`, schema: route.input, role: "input" as const },
      ...outputsOf(route.output).map(({ schema, status }) => ({
        key: `${i}_out_${status ?? ""}`,
        schema,
        role: "output" as const,
      })),
    ]),
  );
  const helpers = createHelpers(components);
  return table.flatMap((entry, i) => {
    const { file, route } = entry;
    const issues: RouteIssue[] = [];
    const visitors: Visitors[] = active.map(({ rule, severity }) =>
      rule.create({
        ...helpers,
        report: ({ at, data }) =>
          issues.push({
            rule: rule.meta.id,
            path: at,
            message: `${fill(rule.meta.message, data)} See ${docsUrl}#${rule.meta.id}`,
            file,
            severity,
          }),
      }),
    );
    const textField = (field: JsonSchema, at: string) => {
      for (const v of visitors) {
        v.textField?.(field, at);
      }
    };
    const json = (
      root: JsonSchema | null,
      at: string,
      direction: "input" | "output",
      skip: (path: string) => boolean = () => false,
    ) => {
      if (root === null) {
        return;
      }
      for (const v of visitors) {
        v.json?.(root, at, direction, skip);
      }
    };

    for (const { status } of outputsOf(route.output)) {
      json(
        roots[`${i}_out_${status ?? ""}`] ?? null,
        status === undefined ? "output" : `output(${status})`,
        "output",
      );
    }
    const input = roots[`${i}_in`] ?? null;
    const fields = helpers.fields(input);
    const params = pathParamsOf(entry);
    if (inputFromOf(route) === "body") {
      json(input, "input", "input", (path) =>
        params.some((key) => isUnder(path, `input.${key}`)),
      );
      for (const key of params) {
        const field = fields.get(key);
        if (field !== undefined) {
          textField(field, `input.${key}`);
        }
      }
    } else {
      for (const [key, field] of fields) {
        textField(field, `input.${key}`);
      }
    }
    for (const key of params) {
      for (const v of visitors) {
        v.pathParam?.(key, fields.get(key), `input.${key}`);
      }
    }
    return issues;
  });
}

export const formatIssues = (issues: RouteIssue[]): string =>
  issues
    .map((i) => `${i.file}: ${i.path} (${i.rule})\n  ${i.message}`)
    .join("\n");
