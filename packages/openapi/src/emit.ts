import type { ApiIR, Operation, Schema } from "@kasugaijs/vite";
import { decodedKey, unrepresentableKey } from "kasugai/internal";

export type OpenApiOperation = {
  operationId: string;
  tags: string[];
  parameters?: {
    name: string;
    in: "query" | "path";
    required: boolean;
    schema: Schema;
  }[];
  requestBody?: {
    required: boolean;
    content: Partial<
      Record<"application/json" | "multipart/form-data", { schema: Schema }>
    >;
  };
  responses: Record<string, unknown>;
  [extension: string]: unknown;
};

export type OpenApiDocument = {
  openapi: "3.1.0";
  info: { title: string; version: string; [key: string]: unknown };
  paths: Record<string, Partial<Record<Operation["method"], OpenApiOperation>>>;
  components: { schemas: Record<string, Schema>; [key: string]: unknown };
  [key: string]: unknown;
};

export type EmitOpenApiOptions = {
  info: OpenApiDocument["info"];
  operation?: (operation: OpenApiOperation, op: Operation) => OpenApiOperation;
};

const reasons: Record<number, string> = {
  200: "OK",
  201: "Created",
  202: "Accepted",
  204: "No Content",
  301: "Moved Permanently",
  302: "Found",
  304: "Not Modified",
};
const describe = (status: number): string => reasons[status] ?? "Success";

const operationOf = (
  op: Operation,
  schemas: Record<string, Schema>,
): OpenApiOperation => {
  const deref = (s: Schema): Schema =>
    typeof s.$ref === "string" && s.$ref.startsWith("#/components/schemas/")
      ? (schemas[s.$ref.slice("#/components/schemas/".length)] ?? s)
      : s;
  const input = op.pathParams.length === 0 ? op.input : deref(op.input);
  const props = input.properties ?? {};
  const pathParameters = op.pathParams.map((name) => ({
    name,
    in: "path" as const,
    required: true,
    schema: props[name] ?? { type: "string" },
  }));
  const restInput: Schema =
    op.pathParams.length === 0
      ? op.input
      : {
          ...input,
          properties: Object.fromEntries(
            Object.entries(props).filter(([k]) => !op.pathParams.includes(k)),
          ),
          ...(input.required === undefined
            ? {}
            : {
                required: input.required.filter(
                  (k) => !op.pathParams.includes(k),
                ),
              }),
        };
  const queryParameters =
    op.inputFrom === "query"
      ? Object.entries(restInput.properties ?? {}).map(([name, schema]) => ({
          name,
          in: "query" as const,
          required: (restInput.required ?? []).includes(name),
          schema,
        }))
      : undefined;
  const parameters = [...pathParameters, ...(queryParameters ?? [])];
  const bodyRequired =
    op.pathParams.length === 0
      ? !op.inputOptional
      : (restInput.required ?? []).length > 0;
  return {
    operationId: op.id,
    tags: op.segments.slice(0, 1),
    ...(parameters.length > 0 ? { parameters } : {}),
    ...(op.inputFrom === "query"
      ? {}
      : {
          requestBody: {
            required: bodyRequired,
            content: {
              [op.inputFrom === "form"
                ? "multipart/form-data"
                : "application/json"]: { schema: restInput },
            },
          },
        }),
    responses:
      op.kind === "stream"
        ? // NOTE: OpenAPI 3.1 has no place for the schema of one stream item (itemSchema in 3.2), so it goes in x-stream-item.
          {
            200: {
              description: "Server-Sent Events",
              content: {
                "text/event-stream": {
                  schema: { type: "string" },
                  "x-stream-item": op.output,
                },
              },
            },
          }
        : Object.fromEntries(
            op.responses.map(({ status, schema }) => [
              status,
              schema === null
                ? { description: describe(status) }
                : {
                    description: describe(status),
                    content: { "application/json": { schema } },
                  },
            ]),
          ),
    ...(op.pagination === null
      ? {}
      : {
          "x-pagination": {
            cursor: op.pagination.cursor,
            ...(op.pagination.next === null
              ? {}
              : { next: op.pagination.next }),
          },
        }),
  };
};

export function emitOpenApi(
  ir: ApiIR,
  options: EmitOpenApiOptions,
): OpenApiDocument {
  const paths: OpenApiDocument["paths"] = {};
  for (const op of ir.operations) {
    paths[op.path] = {
      ...paths[op.path],
      [op.method]:
        options.operation === undefined
          ? operationOf(op, ir.schemas)
          : options.operation(operationOf(op, ir.schemas), op),
    };
  }
  const doc: OpenApiDocument = {
    openapi: "3.1.0",
    info: options.info,
    paths,
    components: { schemas: { ...ir.schemas } },
  };
  return withoutMarkers(doc);
}

const isDocument = (v: unknown): v is OpenApiDocument =>
  typeof v === "object" && v !== null && "openapi" in v && "paths" in v;

function withoutMarkers(doc: OpenApiDocument): OpenApiDocument {
  const parsed: unknown = JSON.parse(
    JSON.stringify(doc, (key, value: unknown) =>
      key === decodedKey || key === unrepresentableKey ? undefined : value,
    ),
  );
  return isDocument(parsed) ? parsed : doc;
}

const methods: readonly string[] = [
  "get",
  "post",
  "put",
  "patch",
  "delete",
] satisfies Operation["method"][];

const isMethod = (method: string): method is Operation["method"] =>
  methods.includes(method);

export function* operationsOf(
  doc: OpenApiDocument,
): Generator<
  [path: string, method: Operation["method"], operation: OpenApiOperation]
> {
  for (const [path, item] of Object.entries(doc.paths)) {
    for (const [method, operation] of Object.entries(item)) {
      if (operation !== undefined && isMethod(method)) {
        yield [path, method, operation];
      }
    }
  }
}
