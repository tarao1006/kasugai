import type {
  ApiIR,
  GeneratePlugin,
  Operation,
  RouteModule,
} from "@kasugaijs/vite";
import type { AnyRoute } from "kasugai";
import {
  emitOpenApi,
  type OpenApiDocument,
  type OpenApiOperation,
} from "./emit.ts";
import { isSpec, type OperationSpec, type Spec } from "./spec.ts";

export type OpenApiOptions = {
  info: OpenApiDocument["info"];
  fileName?: string;
  operation?: (
    operation: OpenApiOperation,
    context: { route: AnyRoute; op: Operation },
  ) => OpenApiOperation;
  document?: (doc: OpenApiDocument, ir: ApiIR) => OpenApiDocument;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const specOf = (op: Operation, module: RouteModule): Spec | undefined => {
  const specs = Object.entries(module.exports).filter(
    (entry): entry is [string, Spec] => isSpec(entry[1]),
  );
  if (specs.length > 1) {
    throw new Error(
      `${op.file}: more than one spec export (${specs.map(([name]) => name).join(", ")})`,
    );
  }
  const [found] = specs;
  if (found === undefined) {
    return undefined;
  }
  const [name, value] = found;
  if (value.route !== module.route) {
    throw new Error(
      `${op.file}: the spec export (${name}) is for another route than the default export`,
    );
  }
  return value;
};

const successStatuses = (op: Operation): number[] =>
  op.kind === "stream" ? [200] : op.responses.map((r) => r.status);

const mergeSpec = (
  operation: OpenApiOperation,
  patch: OperationSpec<number>,
  op: Operation,
): OpenApiOperation => {
  const { responses, ...rest } = patch;
  const merged: Record<string, unknown> = { ...operation.responses };
  for (const [key, response] of Object.entries(responses ?? {})) {
    const status = Number(key);
    if (status >= 200 && status < 400) {
      if (!successStatuses(op).includes(status)) {
        throw new Error(
          `${op.file}: the spec has a ${status} response, but the route responds with ${successStatuses(op).join(", ")}`,
        );
      }
    } else if (status >= 400 && status < 600) {
      if (typeof response?.description !== "string") {
        throw new Error(
          `${op.file}: the spec's ${status} response needs a description`,
        );
      }
    } else {
      throw new Error(
        `${op.file}: the spec has a response with an invalid status (${key})`,
      );
    }
    const base = merged[key];
    merged[key] = { ...(isRecord(base) ? base : {}), ...response };
  }
  return { ...operation, ...rest, responses: merged };
};

export function openapi(options: OpenApiOptions): GeneratePlugin {
  return {
    name: "@kasugaijs/openapi",
    generate: ({ ir, moduleOf }) => {
      const doc = emitOpenApi(ir, {
        info: options.info,
        operation: (generated, op) => {
          const module = moduleOf(op);
          const configured =
            options.operation?.(generated, { route: module.route, op }) ??
            generated;
          const found = specOf(op, module);
          if (found === undefined) {
            return configured;
          }
          return typeof found.patch === "function"
            ? found.patch(configured)
            : mergeSpec(configured, found.patch, op);
        },
      });
      const final = options.document?.(doc, ir) ?? doc;
      return {
        [options.fileName ?? "openapi.json"]:
          `${JSON.stringify(final, null, 2)}\n`,
      };
    },
  };
}
