export { createRouter, isRoute, OutputError } from "./route.ts";
import type { OutputError } from "./route.ts";
export { KasugaiError } from "./errors.ts";
export type { KasugaiErrorCode } from "./errors.ts";

export interface KasugaiErrors {
  OUTPUT_MISMATCH: OutputError;
}
export type {
  AnyRoute,
  HandlerInput,
  HandlerOutput,
  HandlerResult,
  HttpMethod,
  InputFrom,
  MutationMethod,
  OutputSpec,
  QueryMethod,
  Route,
  RouteDef,
  RouteKind,
  Router,
  StatusOutputs,
  StreamDef,
} from "./route.ts";
export { routeList, routeTableFromModules } from "./table.ts";
export type {
  PathOptions,
  RouteEntry,
  RouteItem,
  RouteListItem,
  RoutesInput,
} from "./table.ts";
export { checkRoutes, formatIssues } from "./check/check-routes.ts";
export type {
  CheckOptions,
  RouteIssue,
  Severity,
} from "./check/check-routes.ts";
export type { CheckLevel, Issue, RuleId, RuleLevels } from "./check/rule.ts";
export type { SchemaAdapter } from "./adapter.ts";
