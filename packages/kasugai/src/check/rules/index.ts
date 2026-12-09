import type { KasugaiRule } from "../rule.ts";
import { array } from "./array.ts";
import { nested } from "./nested.ts";
import { notJson } from "./not-json.ts";
import { notString } from "./not-string.ts";
import { pathParam } from "./path-param.ts";

export const rules: readonly KasugaiRule[] = [
  notString,
  array,
  nested,
  notJson,
  pathParam,
];
