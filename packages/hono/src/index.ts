import type { Context, Env, Hono, MiddlewareHandler, Schema } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode, StatusCode } from "hono/utils/http-status";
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

export type Entry<Meta, Ctx, E extends Env = Env> = {
  method: string;
  path: string;
  route: Route<Meta, Ctx>;
  target: "query" | "json" | "form";
  use: MiddlewareHandler<E>[];
  validate: MiddlewareHandler<E>;
  handler: MiddlewareHandler<E>;
};

const inputs = new WeakMap<object, unknown>();

export async function readInput(
  c: Context,
  target: "query" | "json" | "form",
): Promise<unknown> {
  if (target === "query") {
    return queryObject(new URL(c.req.url).searchParams);
  }
  if (target === "form") {
    if (!isFormContentType(c.req.header("content-type") ?? "")) {
      return {};
    }
    try {
      return formObject(await c.req.raw.formData());
    } catch {
      throw new HTTPException(400, {
        message: "Malformed form data in request body",
      });
    }
  }
  if (
    !/^application\/([a-z-.]+\+)?json/i.test(c.req.header("content-type") ?? "")
  ) {
    return {};
  }
  try {
    return await c.req.json();
  } catch {
    throw new HTTPException(400, { message: "Malformed JSON in request body" });
  }
}

export const setInput = (c: Context, input: unknown): void =>
  void inputs.set(c, input);

export type EnvFor<Ctx> = Env & ({} extends Ctx ? unknown : { Variables: Ctx });

export function routeEntries<
  Meta,
  Ctx extends object,
  E extends EnvFor<Ctx> = EnvFor<Ctx>,
  U extends MiddlewareHandler<E> = never,
>(
  router: Router<Meta, Ctx, U>,
  routes: RoutesInput<unknown, unknown>,
): Entry<Meta, Ctx, E>[] {
  return routesOf(router, routes).map(({ path, route }) => {
    const from = inputFromOf(route);
    const target = from === "body" ? "json" : from;
    return {
      method: route.method.toUpperCase(),
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      use: [...route.use] as MiddlewareHandler<E>[],
      path: toColonPath(path),
      route,
      target,
      validate: async (c, next) => {
        const raw = await readInput(c, target);
        const merged = mergePathParams(
          raw,
          c.req.param() as Record<string, string>,
        );
        const data = merged.issues === undefined ? merged.value : raw;
        const result =
          merged.issues === undefined
            ? await validateInput(route.input, data)
            : { issues: merged.issues };
        if (result.issues !== undefined) {
          return c.json({ data, error: result.issues, success: false }, 400);
        }
        setInput(c, result.value);
        await next();
        return undefined;
      },
      handler: async (c) => {
        const result = route.handler({
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion
          ctx: c.var as Ctx,
          input: inputs.get(c),
        });
        if (route.kind === "stream") {
          return new Response(await sseStream(route, result), {
            headers: sseHeaders,
          });
        }
        const { status, body } = await respondWith(route, await result);
        // NOTE: Hono narrows the status of c.json and c.body to fixed sets such as ContentfulStatusCode.
        if (body === undefined && isStatusCode(status)) {
          return c.body(null, status);
        }
        if (body !== undefined && isContentfulStatusCode(status)) {
          return c.json(body, status);
        }
        throw new Error(`kasugai: cannot respond with status ${status}`);
      },
    };
  });
}

const isStatusCode = (status: number): status is StatusCode =>
  Number.isInteger(status) && status >= 100 && status <= 599;

const isContentfulStatusCode = (
  status: number,
): status is ContentfulStatusCode =>
  isStatusCode(status) && ![101, 204, 205, 304].includes(status);

export type RegisterOptions<Meta, Ctx, E extends Env> = {
  handlers?: (entry: Entry<Meta, Ctx, E>) => MiddlewareHandler<E>[];
};

export function registerRoutes<
  Meta,
  Ctx extends object,
  E extends EnvFor<Ctx>,
  U extends MiddlewareHandler<E> = never,
>(
  app: Hono<E, Schema, string>,
  router: Router<Meta, Ctx, U>,
  routes: RoutesInput<unknown, unknown>,
  options: RegisterOptions<Meta, Ctx, E> = {},
): void {
  const handlers =
    options.handlers ??
    ((e: Entry<Meta, Ctx, E>): MiddlewareHandler<E>[] => [
      ...e.use,
      e.validate,
      e.handler,
    ]);
  for (const entry of routeEntries<Meta, Ctx, E, U>(router, routes)) {
    // NOTE: Hono's app.on has no overload for handlers spread from an array.
    (
      app.on as (
        method: string,
        path: string,
        ...hs: MiddlewareHandler<E>[]
      ) => unknown
    )(entry.method, entry.path, ...handlers(entry));
  }
}
