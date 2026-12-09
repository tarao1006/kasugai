import { HTTPError, type H3Event, type Middleware } from "h3";
import type { HttpMethod } from "kasugai";
import {
  formObject,
  inputFromOf,
  isFormContentType,
  mergePathParams,
  respondWith,
  queryObject,
  type Route,
  type Router,
  type RoutesInput,
  toColonPath,
  routesOf,
  validateInput,
  sseHeaders,
  sseStream,
} from "kasugai/internal";

type Method = HttpMethod;
type Handler = (event: H3Event) => Promise<unknown>;
export type H3Like = {
  on(
    method: Method,
    route: string,
    handler: Handler,
    opts?: { middleware?: Middleware[] },
  ): unknown;
};

export type Entry<Meta, Ctx> = {
  method: Method;
  path: string;
  route: Route<Meta, Ctx>;
  target: "query" | "json" | "form";
  use: Middleware[];
  validate: Middleware;
  handler: Handler;
};

const inputs = new WeakMap<object, unknown>();

export async function readInput(
  event: H3Event,
  target: "query" | "json" | "form",
): Promise<unknown> {
  if (target === "query") {
    return queryObject(event.url.searchParams);
  }
  if (target === "form") {
    if (!isFormContentType(event.req.headers.get("content-type") ?? "")) {
      return {};
    }
    try {
      return formObject(await event.req.formData());
    } catch {
      throw new HTTPError({
        status: 400,
        message: "Malformed form data in request body",
      });
    }
  }
  if (
    !/^application\/([a-z-.]+\+)?json/i.test(
      event.req.headers.get("content-type") ?? "",
    )
  ) {
    return {};
  }
  try {
    return await event.req.json();
  } catch {
    throw new HTTPError({
      status: 400,
      message: "Malformed JSON in request body",
    });
  }
}

export const setInput = (event: H3Event, input: unknown): void =>
  void inputs.set(event, input);

export type RegisterOptions<Meta, Ctx> = {
  context: (event: H3Event) => NoInfer<Ctx> | Promise<NoInfer<Ctx>>;
  handlers?: (entry: Entry<Meta, Ctx>) => [...Middleware[], Handler];
};

type OptionsArgs<Meta, Ctx> = {} extends Ctx
  ? [options?: Partial<RegisterOptions<Meta, Ctx>>]
  : [options: RegisterOptions<Meta, Ctx>];

export function routeEntries<
  Meta,
  Ctx extends object,
  U extends Middleware = never,
>(
  router: Router<Meta, Ctx, U>,
  routes: RoutesInput<unknown, unknown>,
  ...[options]: OptionsArgs<Meta, Ctx>
): Entry<Meta, Ctx>[] {
  const context = async (event: H3Event): Promise<Ctx> =>
    options?.context === undefined
      ? // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        ({} as Ctx)
      : options.context(event);
  return routesOf(router, routes).map(({ path, route }) => {
    const from = inputFromOf(route);
    const target = from === "body" ? "json" : from;
    return {
      method: route.method,
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      use: [...route.use] as Middleware[],
      path: toColonPath(path),
      route,
      target,
      validate: async (event, next) => {
        const raw = await readInput(event, target);
        const merged = mergePathParams(raw, event.context.params ?? {});
        const data = merged.issues === undefined ? merged.value : raw;
        const result =
          merged.issues === undefined
            ? await validateInput(route.input, data)
            : { issues: merged.issues };
        if (result.issues !== undefined) {
          return Response.json(
            { data, error: result.issues, success: false },
            { status: 400 },
          );
        }
        setInput(event, result.value);
        return next();
      },
      handler: async (event) => {
        const result = route.handler({
          ctx: await context(event),
          input: inputs.get(event),
        });
        if (route.kind === "stream") {
          return new Response(await sseStream(route, result), {
            headers: sseHeaders,
          });
        }
        const { status, body } = await respondWith(route, await result);
        return body === undefined
          ? new Response(null, { status })
          : Response.json(body, { status });
      },
    };
  });
}

export function registerRoutes<
  Meta,
  Ctx extends object,
  U extends Middleware = never,
>(
  app: H3Like,
  router: Router<Meta, Ctx, U>,
  routes: RoutesInput<unknown, unknown>,
  ...args: OptionsArgs<Meta, Ctx>
): void {
  const handlers =
    args[0]?.handlers ??
    ((e: Entry<Meta, Ctx>): [...Middleware[], Handler] => [
      ...e.use,
      e.validate,
      e.handler,
    ]);
  for (const entry of routeEntries<Meta, Ctx, U>(router, routes, ...args)) {
    const list = handlers(entry);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    app.on(entry.method, entry.path, list.at(-1) as Handler, {
      middleware: list.slice(0, -1),
    });
  }
}
