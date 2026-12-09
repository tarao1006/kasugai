import { openAsBlob } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { type HttpMethod, KasugaiError } from "kasugai";
import {
  inputFromOf,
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

type UploadedFile = {
  fieldname: string;
  originalname: string;
  mimetype: string;
  buffer?: Uint8Array;
  path?: string;
};
type Request = IncomingMessage & {
  originalUrl: string;
  body?: unknown;
  params?: Record<string, string | string[]>;
  file?: UploadedFile;
  files?: UploadedFile[] | Record<string, UploadedFile[]>;
};
type Response = ServerResponse & {
  locals: Record<string, unknown>;
  status(code: number): Response;
  json(body: unknown): unknown;
};
type Next = (err?: unknown) => void;
export type Handler = (req: Request, res: Response, next: Next) => void;
type Method = HttpMethod;
export type RouterLike = Record<
  Method,
  (path: string, ...handlers: Handler[]) => unknown
>;

export class MissingBodyParserError extends KasugaiError {
  static override readonly kasugaiCode = "MISSING_BODY_PARSER";
  declare readonly code: "MISSING_BODY_PARSER";
  constructor(parser = "express.json()") {
    super(
      "MISSING_BODY_PARSER",
      `The request body was not parsed. Add ${parser} before the routes`,
    );
    this.name = "MissingBodyParserError";
  }
}

declare module "kasugai" {
  interface KasugaiErrors {
    MISSING_BODY_PARSER: MissingBodyParserError;
  }
}

export type Entry<Meta, Ctx> = {
  method: Method;
  path: string;
  route: Route<Meta, Ctx>;
  target: "query" | "json" | "form";
  use: Handler[];
  validate: Handler;
  handler: Handler;
};

// NOTE: express v5 makes req.query a getter that cannot be reassigned, so validated input is kept outside req.
const inputs = new WeakMap<object, unknown>();

export async function readInput(
  req: Request,
  target: "query" | "json" | "form",
): Promise<unknown> {
  // NOTE: express v4 (qs) and v5 (querystring) parse req.query differently, so the query is read from the URL.
  if (target === "query") {
    return queryObject(
      new URL(req.originalUrl, "http://localhost").searchParams,
    );
  }
  const contentType = req.headers["content-type"] ?? "";
  if (target === "form") {
    if (/^multipart\/form-data/i.test(contentType)) {
      return multipartObject(req);
    }
    if (/^application\/x-www-form-urlencoded/i.test(contentType)) {
      return parsedBody(req, "express.urlencoded()");
    }
    return {};
  }
  if (/^application\/([a-z-.]+\+)?json/i.test(contentType)) {
    return parsedBody(req, "express.json()");
  }
  return {};
}

const hasBody = (req: Request): boolean =>
  req.headers["transfer-encoding"] !== undefined ||
  req.headers["content-length"] !== undefined;

function parsedBody(req: Request, parser: string): unknown {
  if (!hasBody(req)) {
    return {};
  }
  if (!req.readableEnded) {
    throw new MissingBodyParserError(parser);
  }
  return req.body ?? {};
}

const uploadsOf = (req: Request): UploadedFile[] => [
  ...(req.file === undefined ? [] : [req.file]),
  ...(Array.isArray(req.files)
    ? req.files
    : Object.values(req.files ?? {}).flat()),
];

const fileOf = async (f: UploadedFile): Promise<File | UploadedFile> => {
  if (f.buffer !== undefined) {
    return new File([new Uint8Array(f.buffer)], f.originalname, {
      type: f.mimetype,
    });
  }
  if (f.path !== undefined) {
    return new File([await openAsBlob(f.path)], f.originalname, {
      type: f.mimetype,
    });
  }
  return f;
};

async function multipartObject(req: Request): Promise<unknown> {
  const body = parsedBody(req, "a multipart parser such as multer");
  const out: Record<string, unknown> =
    typeof body === "object" && body !== null && !ArrayBuffer.isView(body)
      ? { ...body }
      : {};
  const uploads = uploadsOf(req);
  const files = await Promise.all(uploads.map(fileOf));
  const grouped = new Map<string, unknown[]>();
  for (const [i, f] of uploads.entries()) {
    grouped.set(f.fieldname, [...(grouped.get(f.fieldname) ?? []), files[i]]);
  }
  for (const [name, list] of grouped) {
    out[name] = list.length === 1 ? list[0] : list;
  }
  return out;
}

const pathParamsOf = (req: Request): Record<string, string> =>
  Object.fromEntries(
    Object.entries(req.params ?? {}).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );

export const setInput = (req: Request, input: unknown): void =>
  void inputs.set(req, input);

// NOTE: express v4 does not catch rejected promises returned by handlers.
const handle =
  (f: (req: Request, res: Response, next: Next) => Promise<void>): Handler =>
  (req, res, next) =>
    void (async () => {
      try {
        await f(req, res, next);
      } catch (e) {
        next(e);
      }
    })();

export type ContextOption<Ctx> = {
  // NOTE: A method signature compares parameters bivariantly, so apps can annotate req and res with the types from @types/express.
  context(req: Request, res: Response): NoInfer<Ctx> | Promise<NoInfer<Ctx>>;
};

export type RegisterOptions<Meta, Ctx> = ContextOption<Ctx> & {
  handlers?: (entry: Entry<Meta, Ctx>) => Handler[];
};

type OptionsArgs<Meta, Ctx> = {} extends Ctx
  ? [options?: Partial<RegisterOptions<Meta, Ctx>>]
  : [options: RegisterOptions<Meta, Ctx>];

export function routeEntries<
  Meta,
  Ctx extends object,
  U extends Handler = never,
>(
  router: Router<Meta, Ctx, U>,
  routes: RoutesInput<unknown, unknown>,
  ...[options]: OptionsArgs<Meta, Ctx>
): Entry<Meta, Ctx>[] {
  const context = async (req: Request, res: Response): Promise<Ctx> =>
    options?.context === undefined
      ? // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        ({} as Ctx)
      : options.context(req, res);
  return routesOf(router, routes).map(({ path, route }) => {
    const from = inputFromOf(route);
    const target = from === "body" ? "json" : from;
    return {
      method: route.method,
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      use: [...route.use] as Handler[],
      path: toColonPath(path),
      route,
      target,
      validate: handle(async (req, res, next) => {
        const raw = await readInput(req, target);
        const merged = mergePathParams(raw, pathParamsOf(req));
        const data = merged.issues === undefined ? merged.value : raw;
        const result =
          merged.issues === undefined
            ? await validateInput(route.input, data)
            : { issues: merged.issues };
        if (result.issues !== undefined) {
          res.status(400).json({ data, error: result.issues, success: false });
          return;
        }
        setInput(req, result.value);
        next();
      }),
      handler: handle(async (req, res) => {
        const result = route.handler({
          ctx: await context(req, res),
          input: inputs.get(req),
        });
        if (route.kind === "stream") {
          const body = Readable.from(await sseStream(route, result));
          res.statusCode = 200;
          for (const [name, value] of Object.entries(sseHeaders)) {
            res.setHeader(name, value);
          }
          res.on("close", () => body.destroy());
          body.pipe(res);
          return;
        }
        const { status, body } = await respondWith(route, await result);
        if (body === undefined) {
          res.status(status).end();
        } else {
          res.status(status).json(body);
        }
      }),
    };
  });
}

export function registerRoutes<
  Meta,
  Ctx extends object,
  U extends Handler = never,
>(
  app: RouterLike,
  router: Router<Meta, Ctx, U>,
  routes: RoutesInput<unknown, unknown>,
  ...args: OptionsArgs<Meta, Ctx>
): void {
  const handlers =
    args[0]?.handlers ?? ((e) => [...e.use, e.validate, e.handler]);
  for (const entry of routeEntries<Meta, Ctx, U>(router, routes, ...args)) {
    app[entry.method](entry.path, ...handlers(entry));
  }
}
