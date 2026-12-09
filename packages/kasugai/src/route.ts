import type { StandardSchemaV1 } from "@standard-schema/spec";
import { KasugaiError } from "./errors.ts";

const routeBrand: unique symbol = Symbol.for("kasugai.route");
export const routerKey: unique symbol = Symbol.for("kasugai.router");

export type QueryMethod = "get" | "post";
export type MutationMethod = "post" | "put" | "patch" | "delete";
export type HttpMethod = QueryMethod | MutationMethod;
type AnySchema = StandardSchemaV1;
export type HandlerInput<S extends AnySchema> = StandardSchemaV1.InferOutput<S>;
export type HandlerOutput<S extends AnySchema> =
  StandardSchemaV1.InferOutput<S>;

export type StatusOutputs = Readonly<Record<number, AnySchema>>;
export type OutputSpec = AnySchema | StatusOutputs;
export type HandlerResult<O extends OutputSpec> = O extends AnySchema
  ? HandlerOutput<O>
  : {
      [K in keyof O & number]: {
        status: K;
        body: O[K] extends AnySchema ? HandlerOutput<O[K]> : never;
      };
    }[keyof O & number];

export type RouteKind = "query" | "mutation" | "stream";

export type Route<
  Meta,
  Ctx,
  I extends AnySchema = AnySchema,
  O extends OutputSpec = OutputSpec,
> = {
  readonly [routeBrand]: true;
  readonly [routerKey]: object;
  kind: RouteKind;
  method: QueryMethod | MutationMethod;
  input: I;
  output: O;
  status: number | undefined;
  inputFrom: InputFrom | undefined;
  meta: Meta;
  use: readonly unknown[];
  handler(args: {
    ctx: Ctx;
    input: HandlerInput<I>;
  }): Promise<unknown> | AsyncIterable<unknown>;
};

// oxlint-disable-next-line typescript/no-explicit-any
export type AnyRoute = Route<any, any>;

type MetaField<Meta> = {} extends Meta ? { meta?: Meta } : { meta: Meta };
type UseField<U> = [U] extends [never]
  ? { use?: undefined }
  : { use?: readonly U[] };

export type RouteDef<
  M extends QueryMethod | MutationMethod,
  Ctx,
  I extends AnySchema,
  O extends OutputSpec,
  U = never,
> = {
  method: M;
  input: I;
  output: O;
  status?: O extends AnySchema ? number : never;
  inputFrom?: InputFrom;
  handler: (args: {
    ctx: Ctx;
    input: HandlerInput<I>;
  }) => Promise<HandlerResult<O>>;
} & UseField<U>;

type Def<
  M extends QueryMethod | MutationMethod,
  Meta,
  Ctx,
  I extends AnySchema,
  O extends OutputSpec,
  U,
> = RouteDef<M, Ctx, I, O, U> & MetaField<Meta>;

export type StreamDef<
  Ctx,
  I extends AnySchema,
  O extends AnySchema,
  U = never,
> = {
  method: QueryMethod;
  input: I;
  output: O;
  inputFrom?: InputFrom;
  handler: (args: {
    ctx: Ctx;
    input: HandlerInput<I>;
  }) => AsyncIterable<HandlerOutput<O>>;
} & UseField<U>;

export type InputFrom = "query" | "body" | "form";

export const inputFromOf = (route: {
  method: HttpMethod;
  inputFrom?: InputFrom | undefined;
}): InputFrom =>
  route.inputFrom ??
  (route.method === "get" || route.method === "delete" ? "query" : "body");

export const isStatusOutputs = (output: OutputSpec): output is StatusOutputs =>
  typeof output === "object" && output !== null && !("~standard" in output);

const checkStatus = (status: number, where: string): void => {
  if (!Number.isInteger(status) || status < 200 || status > 399) {
    throw new Error(`Success status must be 200-399 (${where}: ${status})`);
  }
};

export type Router<Meta, Ctx, U = never> = {
  readonly [routerKey]: object;
  query: <I extends AnySchema, O extends OutputSpec>(
    def: Def<QueryMethod, Meta, Ctx, I, O, U>,
  ) => Route<Meta, Ctx, I, O>;
  mutation: <I extends AnySchema, O extends OutputSpec>(
    def: Def<MutationMethod, Meta, Ctx, I, O, U>,
  ) => Route<Meta, Ctx, I, O>;
  stream: <I extends AnySchema, O extends AnySchema>(
    def: StreamDef<Ctx, I, O, U> & MetaField<Meta>,
  ) => Route<Meta, Ctx, I, O>;
  context: <C>() => Router<Meta, C, U>;
  meta: <M>() => Router<M, Ctx, U>;
  middleware: <M>() => Router<Meta, Ctx, M>;
};

const useOf = (def: {
  use?: readonly unknown[] | undefined;
}): readonly unknown[] => def.use ?? [];

function routerOf<Meta, Ctx, U>(): Router<Meta, Ctx, U> {
  const token = {};
  const make =
    <M extends QueryMethod | MutationMethod>(kind: "query" | "mutation") =>
    <I extends AnySchema, O extends OutputSpec>(
      def: Def<M, Meta, Ctx, I, O, U>,
    ): Route<Meta, Ctx, I, O> => {
      if (isStatusOutputs(def.output)) {
        for (const key of Object.keys(def.output)) {
          checkStatus(Number(key), "output key");
        }
      }
      if (def.status !== undefined) {
        checkStatus(def.status, "status");
      }
      return {
        [routeBrand]: true,
        [routerKey]: token,
        kind,
        method: def.method,
        input: def.input,
        output: def.output,
        status: def.status,
        inputFrom: def.inputFrom,
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        meta: (def.meta ?? {}) as Meta,
        use: useOf(def),
        handler: def.handler,
      };
    };
  const stream = <I extends AnySchema, O extends AnySchema>(
    def: StreamDef<Ctx, I, O, U> & MetaField<Meta>,
  ): Route<Meta, Ctx, I, O> => ({
    [routeBrand]: true,
    [routerKey]: token,
    kind: "stream",
    method: def.method,
    input: def.input,
    output: def.output,
    status: undefined,
    inputFrom: def.inputFrom,
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    meta: (def.meta ?? {}) as Meta,
    use: useOf(def),
    handler: def.handler,
  });
  return {
    [routerKey]: token,
    query: make<QueryMethod>("query"),
    mutation: make<MutationMethod>("mutation"),
    stream,
    context: <C>() => routerOf<Meta, C, U>(),
    meta: <M>() => routerOf<M, Ctx, U>(),
    middleware: <M>() => routerOf<Meta, Ctx, M>(),
  };
}

export function createRouter(): Router<{}, {}> {
  return routerOf<{}, {}, never>();
}

export const isRoute = (v: unknown): v is AnyRoute =>
  typeof v === "object" && v !== null && routeBrand in v;

export class OutputError extends KasugaiError {
  static override readonly kasugaiCode = "OUTPUT_MISMATCH";
  declare readonly code: "OUTPUT_MISMATCH";
  readonly issues: readonly unknown[];
  constructor(issues: readonly unknown[]) {
    super(
      "OUTPUT_MISMATCH",
      "The handler result does not match the output schema",
    );
    this.name = "OutputError";
    this.issues = issues;
  }
}

const issuesOf = (e: unknown): readonly unknown[] =>
  typeof e === "object" &&
  e !== null &&
  "issues" in e &&
  Array.isArray(e.issues)
    ? e.issues
    : [e];

const isAsyncIterable = (v: unknown): v is AsyncIterable<unknown> =>
  typeof v === "object" && v !== null && Symbol.asyncIterator in v;

export async function encodeOutput(
  schema: AnySchema,
  value: unknown,
): Promise<unknown> {
  if ("encode" in schema && typeof schema.encode === "function") {
    try {
      return schema.encode(value);
    } catch (e) {
      throw new OutputError(issuesOf(e));
    }
  }
  const result = await schema["~standard"].validate(value);
  if (result.issues !== undefined) {
    throw new OutputError(result.issues);
  }
  return result.value;
}

export async function respondWith(
  route: AnyRoute,
  result: unknown,
): Promise<{ status: number; body: unknown }> {
  const output = route.output;
  if (!isStatusOutputs(output)) {
    const body = await encodeOutput(output, result);
    return { status: route.status ?? (body === undefined ? 204 : 200), body };
  }
  const isObject = typeof result === "object" && result !== null;
  const status: unknown =
    isObject && "status" in result ? result.status : undefined;
  const body: unknown = isObject && "body" in result ? result.body : undefined;
  const schema = typeof status === "number" ? output[status] : undefined;
  if (schema === undefined || typeof status !== "number") {
    throw new OutputError([
      {
        message: `The status returned by the handler (${String(status)}) is not in output`,
        path: ["status"],
      },
    ]);
  }
  return { status, body: await encodeOutput(schema, body) };
}

export const sseHeaders: Record<string, string> = {
  "content-type": "text/event-stream; charset=utf-8",
  "cache-control": "no-cache",
  "x-accel-buffering": "no",
};

export async function sseStream(
  route: AnyRoute,
  iterable: unknown,
): Promise<ReadableStream<Uint8Array>> {
  const output = route.output;
  if (isStatusOutputs(output)) {
    throw new TypeError("The output of a stream route must be a single schema");
  }
  if (!isAsyncIterable(iterable)) {
    throw new TypeError(
      "The handler of a stream route must return an AsyncIterable",
    );
  }
  const iterator = iterable[Symbol.asyncIterator]();
  let pending = await iterator.next();
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        if (pending.done === true) {
          controller.close();
          return;
        }
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify(await encodeOutput(output, pending.value))}\n\n`,
          ),
        );
        pending = await iterator.next();
      } catch {
        controller.enqueue(encoder.encode("event: error\ndata: {}\n\n"));
        controller.close();
        await iterator.return?.();
      }
    },
    async cancel() {
      await iterator.return?.();
    },
  });
}

export const validateInput = async (
  schema: AnySchema,
  value: unknown,
): Promise<StandardSchemaV1.Result<unknown>> =>
  await schema["~standard"].validate(value);

export function mergePathParams(
  data: unknown,
  params: Record<string, string>,
):
  | { value: unknown; issues?: undefined }
  | { issues: { message: string; path: string[] }[] } {
  const keys = Object.keys(params);
  if (keys.length === 0) {
    return { value: data };
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return {
      issues: [
        {
          message: "The body must be an object in a route with path parameters",
          path: [],
        },
      ],
    };
  }
  const clash = keys.filter((k) => Object.hasOwn(data, k));
  if (clash.length > 0) {
    return {
      issues: clash.map((k) => ({
        message: `${k} has the same name as a path parameter. Pass it as the path parameter`,
        path: [k],
      })),
    };
  }
  return { value: { ...data, ...params } };
}

export const isFormContentType = (contentType: string): boolean =>
  /^(multipart\/form-data|application\/x-www-form-urlencoded)/i.test(
    contentType,
  );

export function formObject(
  form: FormData,
): Record<string, FormDataEntryValue | FormDataEntryValue[]> {
  const out: Record<string, FormDataEntryValue | FormDataEntryValue[]> = {};
  for (const key of new Set(form.keys())) {
    const all = form.getAll(key);
    const [first] = all;
    out[key] = all.length === 1 && first !== undefined ? first : all;
  }
  return out;
}

export function queryObject(
  params: URLSearchParams,
): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const key of new Set(params.keys())) {
    const all = params.getAll(key);
    const [first] = all;
    out[key] = all.length === 1 && first !== undefined ? first : all;
  }
  return out;
}
