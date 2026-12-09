import {
  type AnyRoute,
  assertUniqueRoutes,
  type InputFrom,
  inputFromOf,
  isStatusOutputs,
  type HttpMethod,
  nameSegmentsOf,
  operationIdOf,
  pathParamsOf,
  refPrefix,
  type RouteEntry,
  type RouteKind,
  type Schema,
  type SchemaAdapter,
  urlPathOf,
} from "kasugai/internal";

export type { Schema };
export type Operation = {
  id: string;
  segments: string[];
  path: string;
  pathParams: string[];
  inputFrom: InputFrom;
  method: HttpMethod;
  kind: RouteKind;
  input: Schema;
  inputOptional: boolean;
  output: Schema | null;
  pagination: { cursor: string; next: string | null } | null;
  responses: { status: number; schema: Schema | null }[];
  withStatus: boolean;
  queryKeyPrefix: string[];
  openapi: OpenApiOperationPatch;
};

export type OpenApiOperationPatch = {
  security?: Record<string, string[]>[];
  deprecated?: boolean;
  summary?: string;
  description?: string;
  tags?: string[];
  [extension: `x-${string}`]: unknown;
};
export type ApiIR = {
  operations: Operation[];
  schemas: Record<string, Schema>;
  unrepresentable: Record<string, number>;
};

export type PaginationSpec = { cursor: string; next?: string };

export type BuildIROptions = {
  pagination?: (route: AnyRoute) => PaginationSpec | null | undefined;
  queryKeyPrefix?: (route: AnyRoute) => string[];
  openapiOperation?: (route: AnyRoute) => OpenApiOperationPatch;
  basePath?: string;
  fileNameInPath?: boolean;
  exclude?: (route: AnyRoute, where: { path: string; file: string }) => boolean;
};

const paginationSpecOf = (
  withStatus: boolean,
  decided: PaginationSpec | null | undefined,
  byDefault: boolean,
): PaginationSpec | null => {
  if (withStatus) {
    return null;
  }
  if (decided !== undefined) {
    return decided;
  }
  return byDefault ? { cursor: "cursor", next: "nextCursor" } : null;
};

export function buildIR(
  allRoutes: RouteEntry[],
  converter: SchemaAdapter,
  options: BuildIROptions = {},
): ApiIR {
  const pathOptions = {
    ...(options.basePath === undefined ? {} : { basePath: options.basePath }),
    ...(options.fileNameInPath === undefined
      ? {}
      : { fileNameInPath: options.fileNameInPath }),
  };
  assertUniqueRoutes(
    allRoutes.map((entry) => ({
      path: urlPathOf(entry, pathOptions),
      method: entry.route.method,
      file: entry.file,
    })),
  );
  const { exclude } = options;
  const table =
    exclude === undefined
      ? allRoutes
      : allRoutes.filter(
          (entry) =>
            !exclude(entry.route, {
              path: urlPathOf(entry, pathOptions),
              file: entry.file,
            }),
        );
  const {
    roots,
    components: schemas,
    unrepresentable,
  } = converter.convert(
    table.flatMap(({ route }, i) => [
      { key: `${i}_in`, schema: route.input, role: "input" as const },
      ...(isStatusOutputs(route.output)
        ? Object.entries(route.output).map(([status, schema]) => ({
            key: `${i}_out_${status}`,
            schema,
            role: "output" as const,
          }))
        : [{ key: `${i}_out`, schema: route.output, role: "output" as const }]),
    ]),
  );
  const deref = (s: Schema): Schema =>
    s.$ref?.startsWith(refPrefix) === true
      ? (schemas[s.$ref.slice(refPrefix.length)] ?? s)
      : s;
  const operations = table.map((entry, i): Operation => {
    const { route } = entry;
    const input = roots[`${i}_in`];
    if (input === undefined || input === null) {
      throw new Error(`buildIR: could not convert the input of ${entry.file}`);
    }
    const withStatus = isStatusOutputs(route.output);
    const output = withStatus ? null : (roots[`${i}_out`] ?? null);
    const responses = withStatus
      ? Object.keys(route.output).map((status) => ({
          status: Number(status),
          schema: roots[`${i}_out_${status}`] ?? null,
        }))
      : [
          {
            status: route.status ?? (output === null ? 204 : 200),
            schema: output,
          },
        ];
    const has = (s: Schema | null, key: string) =>
      s !== null &&
      typeof deref(s) === "object" &&
      key in (deref(s).properties ?? {});
    const decided = options.pagination?.(route);
    const spec = paginationSpecOf(
      withStatus,
      decided,
      has(input, "cursor") && has(output, "nextCursor"),
    );
    if (spec !== null && !has(input, spec.cursor)) {
      throw new Error(
        `${entry.file}: the pagination cursor (${spec.cursor}) is not a field of the input`,
      );
    }
    if (spec !== null && spec.next !== undefined && !has(output, spec.next)) {
      throw new Error(
        `${entry.file}: the pagination next (${spec.next}) is not a top-level field of the output`,
      );
    }
    return {
      id: operationIdOf(entry),
      segments: nameSegmentsOf(entry),
      path: urlPathOf(entry, pathOptions),
      pathParams: pathParamsOf(entry),
      method: route.method,
      kind: route.kind,
      inputFrom: inputFromOf(route),
      input: inputFromOf(route) === "body" ? input : deref(input),
      inputOptional: (deref(input).required ?? []).length === 0,
      output,
      pagination:
        spec === null ? null : { cursor: spec.cursor, next: spec.next ?? null },
      responses,
      withStatus,
      queryKeyPrefix: options.queryKeyPrefix?.(route) ?? [],
      openapi: options.openapiOperation?.(route) ?? {},
    };
  });
  return { operations, schemas, unrepresentable };
}
