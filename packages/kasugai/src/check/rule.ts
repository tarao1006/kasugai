import type { JsonSchema } from "../json-schema.ts";
import type { Helpers } from "./helpers.ts";

export type RuleId =
  | "not-string"
  | "array"
  | "nested"
  | "not-json"
  | "path-param";
export type CheckLevel = "error" | "warn" | "off";
export type RuleLevels = Partial<Record<RuleId, CheckLevel>>;

export type Issue = {
  rule: RuleId;
  path: string;
  message: string;
};

export type Report = {
  at: string;
  data?: Record<string, string>;
};

export type RuleContext = Helpers & { report: (found: Report) => void };

export type Visitors = {
  textField?: (field: JsonSchema, at: string) => void;
  json?: (
    root: JsonSchema,
    at: string,
    direction: "input" | "output",
    skip: (path: string) => boolean,
  ) => void;
  pathParam?: (key: string, field: JsonSchema | undefined, at: string) => void;
};

export type KasugaiRule = {
  meta: { id: RuleId; message: string };
  create: (context: RuleContext) => Visitors;
};

export const docsUrl =
  "https://tarao1006.github.io/kasugai/docs/guides/schema-checks";
