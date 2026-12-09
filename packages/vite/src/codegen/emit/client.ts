import type { ApiIR, Operation } from "../ir.ts";
import { jsonSchemaToTs } from "../json-schema-to-ts.ts";
import {
  insert,
  keyHead,
  pageInputType,
  pascal,
  render,
  scopeNames,
  scopeParam,
  scopeType,
  type Tree,
} from "./shared.ts";

const reserved = new Set([
  "HTTPError",
  "StreamError",
  "toFormData",
  "toText",
  "parseSuccess",
  "safe",
  "ClientOptions",
  "ApiClient",
  "QueryScope",
  "createApiClient",
  "createQueries",
  "createMutations",
  "Response",
  "Error",
  "Promise",
  "Record",
  "Omit",
  "Array",
  "Object",
  "String",
  "JSON",
  "URLSearchParams",
  "fetch",
  "FormData",
  "Blob",
  "TextDecoderStream",
  "AbortSignal",
  "AsyncGenerator",
  "AsyncIterable",
]);

const rename = (n: string) => (reserved.has(n) ? `${n}_` : n);

const outputTypeOf = (op: Operation): string => {
  if (op.withStatus) {
    return op.responses
      .map(
        (r) =>
          `{ status: ${r.status}; data: ${r.schema === null ? "undefined" : jsonSchemaToTs(r.schema)} }`,
      )
      .join(" | ");
  }
  return op.output === null ? "void" : jsonSchemaToTs(op.output);
};

const avoidReserved = (ir: ApiIR): ApiIR => {
  const clash = Object.keys(ir.schemas).filter((n) => reserved.has(n));
  if (clash.length === 0) {
    return ir;
  }
  const text = JSON.stringify({
    operations: ir.operations,
    schemas: Object.fromEntries(
      Object.entries(ir.schemas).map(([n, s]) => [rename(n), s]),
    ),
  }).replace(
    /"#\/components\/schemas\/([^"]+)"/g,
    (_, n: string) => `"#/components/schemas/${rename(n)}"`,
  );
  return { ...ir, ...JSON.parse(text) };
};

export type EmitClientOptions = {
  banner?: (ir: ApiIR) => string;
  footer?: (ir: ApiIR) => string;
};

const runtime = `export class HTTPError extends Error {
  readonly response: Response;
  constructor(response: Response) {
    super(\`HTTP \${response.status}\`);
    this.name = "HTTPError";
    this.response = response;
  }
  get status(): number {
    return this.response.status;
  }
}

export class StreamError extends Error {
  constructor() {
    super("The server failed during the stream");
    this.name = "StreamError";
  }
}

export const parseSuccess = async (res: Response): Promise<unknown> => {
  if (res.status === 204) return undefined;
  const text = await res.text();
  return text === "" ? undefined : JSON.parse(text);
};

const toText = (value: unknown): string => {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") return String(value);
  return JSON.stringify(value) ?? "";
};

const toFormData = (input: Record<string, unknown>): FormData => {
  const form = new FormData();
  for (const [key, value] of Object.entries(input)) {
    for (const v of Array.isArray(value) ? value : [value]) {
      if (v === undefined) continue;
      form.append(key, v instanceof Blob ? v : toText(v));
    }
  }
  return form;
};

export const safe = async <T>(promise: Promise<T>): Promise<[error: unknown, data: undefined] | [error: undefined, data: T]> => {
  try {
    return [undefined, await promise];
  } catch (error) {
    return [error, undefined];
  }
};

export type ClientOptions = {
  baseUrl: string;
  fetch?: typeof fetch;
  headers?: () => Record<string, string> | Promise<Record<string, string>>;
  onResponse?: (res: Response) => unknown;
};
`;

const callParts = (op: ApiIR["operations"][number]): string[] => {
  const byDefault =
    op.method === "get" || op.method === "delete" ? "query" : "body";
  return [
    ...(op.inputFrom === byDefault ? [] : [`inputFrom: "${op.inputFrom}"`]),
    ...(op.withStatus ? ["withStatus: true"] : []),
  ];
};
const callOptions = (op: ApiIR["operations"][number]): string =>
  callParts(op).length === 0 ? "" : `, { ${callParts(op).join(", ")} }`;

export function emitClient(
  input: ApiIR,
  options: EmitClientOptions = {},
): { client: string; query: string } {
  const ir = avoidReserved(input);
  const scopes = scopeNames(ir);
  const named = Object.entries(ir.schemas).map(([name, s]) =>
    s.type === "string" && s.enum !== undefined
      ? `export const ${name} = ${JSON.stringify(s.enum)} as const;\nexport type ${name} = (typeof ${name})[number];`
      : `export type ${name} = ${jsonSchemaToTs(s)};`,
  );
  const types: string[] = [];
  const calls: Tree = new Map();
  const queries: Tree = new Map();
  const mutations: Tree = new Map();
  const typeImports: string[] = [];
  let needsInfinite = false;
  let needsQueryOptions = false;
  let needsStreamed = false;
  for (const op of ir.operations) {
    const T = op.segments.map(pascal).join("");
    types.push(
      `export type ${T}Input = ${jsonSchemaToTs(op.input, "", { fromText: op.inputFrom !== "body" })};`,
    );
    const outputType = outputTypeOf(op);
    types.push(`export type ${T}Output = ${outputType};`);
    typeImports.push(`${T}Input`);
    const param = `input${op.inputOptional ? "?" : ""}: ${T}Input`;
    if (op.kind === "stream") {
      insert(
        calls,
        op.segments,
        `(${param}, requestOptions?: { signal?: AbortSignal }) => stream<${T}Output>("${op.method.toUpperCase()}", "${op.path}", input, { ${[...callParts(op), "signal: requestOptions?.signal"].join(", ")} })`,
      );
    } else {
      insert(
        calls,
        op.segments,
        `(${param}) => call<${T}Output>("${op.method.toUpperCase()}", "${op.path}", input${callOptions(op)})`,
      );
    }
    const callee = `api.${op.segments.join(".")}`;
    const names = op.segments.map((s) => JSON.stringify(s)).join(", ");
    if (op.kind === "stream") {
      needsStreamed = true;
      needsQueryOptions = true;
      // NOTE: TanStack Query's experimental_streamedQuery builds a queryFn that collects each chunk into an array.
      insert(
        queries,
        op.segments,
        `(${param}) => queryOptions({ queryKey: [${keyHead(op.queryKeyPrefix)}${names}, input ?? {}] as const, queryFn: streamedQuery({ streamFn: ({ signal }) => ${callee}(input, { signal }) }) })`,
      );
      continue;
    }
    if (op.kind === "mutation") {
      insert(
        mutations,
        op.segments,
        `() => mutationOptions({ mutationKey: [${names}] as const, mutationFn: (input: ${T}Input) => ${callee}(input) })`,
      );
      continue;
    }
    if (op.pagination !== null) {
      needsInfinite = true;
      const cursor = JSON.stringify(op.pagination.cursor);
      const next = op.pagination.next;
      const Cursor = `${T}Input[${cursor}]`;
      const pageOptions =
        next === null
          ? `, options: { getNextPageParam: (page: ${T}Output, pages: ${T}Output[]) => ${Cursor} | null | undefined }`
          : "";
      const getNext =
        next === null
          ? "(page, pages) => options.getNextPageParam(page, pages) ?? undefined"
          : `(page) => page[${JSON.stringify(next)}] ?? undefined`;
      if (next === null) {
        typeImports.push(`${T}Output`);
      }
      insert(
        queries,
        op.segments,
        `(input: ${pageInputType(op, `${T}Input`, op.pagination.cursor)}${pageOptions}) => infiniteQueryOptions({ queryKey: [${keyHead(op.queryKeyPrefix)}${names}, input] as const, ` +
          `queryFn: ({ pageParam }) => ${callee}(pageParam === undefined ? input : { ...input, [${cursor}]: pageParam }), ` +
          `initialPageParam: undefined as ${Cursor} | undefined, getNextPageParam: ${getNext} })`,
      );
      continue;
    }
    needsQueryOptions = true;
    insert(
      queries,
      op.segments,
      `(${param}) => queryOptions({ queryKey: [${keyHead(op.queryKeyPrefix)}${names}, input ?? {}] as const, queryFn: () => ${callee}(input) })`,
    );
  }
  const tanstackImports = [
    ...(needsInfinite ? ["infiniteQueryOptions"] : []),
    ...(mutations.size > 0 ? ["mutationOptions"] : []),
    ...(needsQueryOptions ? ["queryOptions"] : []),
    ...(needsStreamed ? ["experimental_streamedQuery as streamedQuery"] : []),
  ];
  const client = `// DO NOT EDIT. generated by kasugai. Exclude this file from your linter and formatter.
${options.banner?.(input) ?? ""}
${runtime}
${[...named, ...types].join("\n\n")}
${scopeType(scopes)}
export const createApiClient = (options: ClientOptions) => {
  const doFetch = options.fetch ?? fetch;
  const onResponse = options.onResponse ?? (async (res: Response) => {
    if (!res.ok) throw new HTTPError(res);
    return parseSuccess(res);
  });
  type CallOptions = { inputFrom?: "query" | "body" | "form"; withStatus?: boolean; signal?: AbortSignal | undefined; accept?: string };
  const send = async (method: string, path: string, input: object | undefined, callOptions: CallOptions): Promise<Response> => {
    const inputFrom = callOptions.inputFrom ?? (method === "GET" || method === "DELETE" ? "query" : "body");
    const inQuery = inputFrom === "query";
    const rest: Record<string, unknown> = { ...input };
    const url = path.replace(/\\{([^}]+)\\}/g, (_, key: string) => {
      const value = rest[key];
      delete rest[key];
      return encodeURIComponent(toText(value));
    });
    const qs = inQuery
      ? new URLSearchParams(Object.entries(rest).flatMap(([k, v]): [string, string][] => (v === undefined ? [] : Array.isArray(v) ? v.map((x) => [k, toText(x)]) : [[k, toText(v)]]))).toString()
      : "";
    // NOTE: fetch sets the content-type with the boundary for a FormData body.
    const headers: Record<string, string> = {
      ...(await options.headers?.()),
      ...(inputFrom === "body" ? { "content-type": "application/json" } : {}),
      ...(callOptions.accept === undefined ? {} : { accept: callOptions.accept }),
    };
    return doFetch(\`\${options.baseUrl}\${url}\${qs === "" ? "" : \`?\${qs}\`}\`, {
      method,
      headers,
      body: inQuery ? null : inputFrom === "form" ? toFormData(rest) : JSON.stringify(rest),
      ...(callOptions.signal === undefined ? {} : { signal: callOptions.signal }),
    });
  };
  // @kasugai-call-start
  function call<T>(method: string, path: string, input: object | undefined, callOptions?: CallOptions): Promise<T>;
  async function call(method: string, path: string, input: object | undefined, callOptions: CallOptions = {}): Promise<unknown> {
    const res = await send(method, path, input, callOptions);
    const data = await onResponse(res);
    return callOptions.withStatus === true ? { status: res.status, data } : data;
  }
  // @kasugai-call-end
  // @kasugai-stream-start
  function stream<T>(method: string, path: string, input: object | undefined, callOptions?: CallOptions): AsyncGenerator<T>;
  async function* stream(method: string, path: string, input: object | undefined, callOptions: CallOptions = {}): AsyncGenerator {
    const res = await send(method, path, input, { ...callOptions, accept: "text/event-stream" });
    if (!res.ok || res.body === null) {
      await onResponse(res);
      throw new HTTPError(res);
    }
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        buffer += value.replace(/\\r\\n/g, "\\n");
        for (let end = buffer.indexOf("\\n\\n"); end >= 0; end = buffer.indexOf("\\n\\n")) {
          const lines = buffer.slice(0, end).split("\\n");
          buffer = buffer.slice(end + 2);
          const event = lines.find((l) => l.startsWith("event:"))?.slice(6).trim() ?? "message";
          const data = lines.filter((l) => l.startsWith("data:")).map((l) => l.slice(5).replace(/^ /, "")).join("\\n");
          if (event === "error") throw new StreamError();
          if (event === "message" && data !== "") yield JSON.parse(data);
        }
      }
    } finally {
      await reader.cancel().catch(() => undefined);
    }
  }
  // @kasugai-stream-end
  return ${render(calls)};
};

export type ApiClient = ReturnType<typeof createApiClient>;
${options.footer?.(input) ?? ""}
`;
  const hasStream = ir.operations.some((o) => o.kind === "stream");
  const hasCall = ir.operations.some((o) => o.kind !== "stream");
  const trimmed = client
    .replace(
      hasCall
        ? /  \/\/ @kasugai-call-(start|end)\n/g
        : /  \/\/ @kasugai-call-start\n[\s\S]*?  \/\/ @kasugai-call-end\n/,
      "",
    )
    .replace(
      hasStream
        ? /  \/\/ @kasugai-stream-(start|end)\n/g
        : /  \/\/ @kasugai-stream-start\n[\s\S]*?  \/\/ @kasugai-stream-end\n/,
      "",
    );
  const query = `// DO NOT EDIT. generated by kasugai. Exclude this file from your linter and formatter.
${tanstackImports.length === 0 ? "" : `import { ${tanstackImports.join(", ")} } from "@tanstack/react-query";`}
import type { ApiClient, ${[...(scopes.length === 0 ? [] : ["QueryScope"]), ...typeImports].join(", ")} } from "./client.gen.ts";

export const createQueries = (${queries.size === 0 ? "_api" : "api"}: ApiClient${queries.size === 0 ? scopeParam(scopes).replace("scope:", "_scope:") : scopeParam(scopes)}) => (${render(queries)});

export const createMutations = (${mutations.size === 0 ? "_api" : "api"}: ApiClient) => (${render(mutations)});
`;
  return { client: trimmed, query };
}
