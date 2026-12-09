import { mkdtempSync, openAsBlob } from "node:fs";
import { rm } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { queryArray } from "@kasugaijs/zod";
import express, { type RequestHandler } from "express";
import express4 from "express4";
import formidable from "formidable";
import {
  createRouter,
  KasugaiError,
  type KasugaiErrorCode,
  type KasugaiErrors,
  OutputError,
} from "kasugai";
import multer from "multer";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";
import { z } from "zod";
import { MissingBodyParserError, registerRoutes } from "../index.ts";
import { type Ctx, r, routes } from "./routes.ts";

type ErrorHandler = (
  err: unknown,
  req: unknown,
  res: express.Response,
  next: (err?: unknown) => void,
) => void;

const statusOf = (err: unknown): number | undefined =>
  typeof err === "object" &&
  err !== null &&
  "status" in err &&
  typeof err.status === "number"
    ? err.status
    : undefined;

const onError: ErrorHandler = (err, _req, res, _next) => {
  if (err instanceof OutputError) {
    res.status(500).json({ error: "output" });
  } else if (err instanceof MissingBodyParserError) {
    res.status(500).json({ error: "no-body-parser" });
  } else if (statusOf(err) === 400) {
    res.status(400).json({ error: "malformed" });
  } else {
    res.status(500).json({ error: "internal" });
  }
};

const post = (body: string, contentType = "application/json"): RequestInit => ({
  method: "POST",
  headers: { "content-type": contentType },
  body,
});

const user = (limit: number | null, tags: string[]) => ({
  id: "1",
  at: "2026-11-29T00:00:00.000Z",
  limit,
  tags,
});

type App = ReturnType<typeof express>;
const versions: [string, () => App][] = [
  ["Express 5", () => express()],
  ["Express 4", () => express4() as unknown as App],
];

describe.each(versions)("%s", (_name, create) => {
  const servers: { close(): void }[] = [];
  const serve = async (app: App): Promise<string> => {
    const server = app.listen(0);
    servers.push(server);
    await new Promise((resolve) => server.once("listening", resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  };
  afterAll(() => {
    for (const s of servers) {
      s.close();
    }
  });

  let base = "";
  beforeAll(async () => {
    const app = create();
    app.use(express.json());
    registerRoutes(app, r, routes, {
      context: (): Ctx => ({ user: "alice" }),
    });
    app.use(onError);
    base = await serve(app);
  });

  const call = async (
    path: string,
    init?: RequestInit,
  ): Promise<[number, unknown]> => {
    const res = await fetch(`${base}${path}`, init);
    return [res.status, res.status === 204 ? null : await res.json()];
  };

  it("decodes the query with the input schema and encodes the output", async () => {
    expect(await call("/users/getUser?id=1&limit=5")).toStrictEqual([
      200,
      user(5, []),
    ]);
  });

  it("reads the same query name twice as an array", async () => {
    expect(await call("/users/getUser?id=1&tags=a&tags=b")).toStrictEqual([
      200,
      user(null, ["a", "b"]),
    ]);
  });

  it("reads a single query value as an array with queryArray", async () => {
    expect(await call("/users/getUser?id=1&tags=a")).toStrictEqual([
      200,
      user(null, ["a"]),
    ]);
  });

  it.each([
    ["a missing field", "/users/getUser?limit=5"],
    ["a string the codec rejects", "/users/getUser?id=1&limit=x"],
  ])("returns 400 with the issues for %s", async (_label, path) => {
    const [status, body] = await call(path);
    expect(status).toBe(400);
    expect(body).toMatchObject({ success: false, error: expect.any(Array) });
  });

  it("reads a JSON body", async () => {
    expect(
      await call("/users/updateUser", post(`{"id":"1","name":"Ada"}`)),
    ).toStrictEqual([200, { id: "1", name: "Ada" }]);
  });

  it("validates a non-JSON body as {}", async () => {
    const [status] = await call(
      "/users/updateUser",
      post(`{"id":"1","name":"Ada"}`, "text/plain"),
    );
    expect(status).toBe(400);
  });

  it("passes malformed JSON from express.json() to the error handler", async () => {
    expect(await call("/users/updateUser", post(`{"id":`))).toStrictEqual([
      400,
      { error: "malformed" },
    ]);
  });

  it("returns 204 when the output has no body", async () => {
    expect(await call("/users/deleteUser", post(`{"id":"1"}`))).toStrictEqual([
      204,
      null,
    ]);
  });

  it("passes errors thrown by the handler to the error handler", async () => {
    expect(await call("/debug/boom")).toStrictEqual([
      500,
      { error: "internal" },
    ]);
  });

  it("throws OutputError when the result does not match the output", async () => {
    expect(await call("/debug/badOutput")).toStrictEqual([
      500,
      { error: "output" },
    ]);
  });

  it("passes the result of context as ctx", async () => {
    expect(await call("/debug/whoami")).toStrictEqual([200, { user: "alice" }]);
  });

  it("throws MissingBodyParserError when express.json() is missing", async () => {
    const app = create();
    registerRoutes(app, r, routes, { context: (): Ctx => ({ user: "alice" }) });
    app.use(onError);
    const url = await serve(app);
    const res = await fetch(
      `${url}/users/updateUser`,
      post(`{"id":"1","name":"Ada"}`),
    );
    expect([res.status, await res.json()]).toStrictEqual([
      500,
      { error: "no-body-parser" },
    ]);
  });

  it("throws MissingBodyParserError when only another parser read nothing", async () => {
    const app = create();
    app.use(express.urlencoded({ extended: false }));
    registerRoutes(app, r, routes, { context: (): Ctx => ({ user: "alice" }) });
    app.use(onError);
    const url = await serve(app);
    const res = await fetch(
      `${url}/users/updateUser`,
      post(`{"id":"1","name":"Ada"}`),
    );
    expect([res.status, await res.json()]).toStrictEqual([
      500,
      { error: "no-body-parser" },
    ]);
  });

  describe("forms", () => {
    const f = createRouter();
    const formRoutes = {
      "/files/describe": f.mutation({
        method: "post",
        inputFrom: "form",
        input: z.object({
          title: z.string(),
          tags: queryArray(z.string()).optional(),
        }),
        output: z.object({ title: z.string(), tags: z.array(z.string()) }),
        handler: async ({ input }) => ({
          title: input.title,
          tags: input.tags ?? [],
        }),
      }),
    };
    const urlencoded = (body: string): RequestInit => ({
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    });
    let formBase = "";
    beforeAll(async () => {
      const app = create();
      app.use(express.urlencoded({ extended: false }));
      registerRoutes(app, f, formRoutes);
      app.use(onError);
      formBase = await serve(app);
    });

    it("reads a urlencoded body parsed by express.urlencoded()", async () => {
      const res = await fetch(
        `${formBase}/files/describe`,
        urlencoded("title=a&tags=x&tags=y"),
      );
      expect([res.status, await res.json()]).toStrictEqual([
        200,
        { title: "a", tags: ["x", "y"] },
      ]);
    });

    it("reads a single value as an array with queryArray", async () => {
      const res = await fetch(
        `${formBase}/files/describe`,
        urlencoded("title=a&tags=x"),
      );
      expect(await res.json()).toStrictEqual({ title: "a", tags: ["x"] });
    });

    it("validates a body of another content type as {}", async () => {
      const res = await fetch(
        `${formBase}/files/describe`,
        post(`{"title":"a"}`),
      );
      expect(res.status).toBe(400);
    });

    it("throws MissingBodyParserError when no parser reads multipart/form-data", async () => {
      const form = new FormData();
      form.append("title", "a");
      const res = await fetch(`${formBase}/files/describe`, {
        method: "POST",
        body: form,
      });
      expect([res.status, await res.json()]).toStrictEqual([
        500,
        { error: "no-body-parser" },
      ]);
    });

    it("throws MissingBodyParserError when express.urlencoded() is missing", async () => {
      const app = create();
      registerRoutes(app, f, formRoutes);
      const seen: unknown[] = [];
      app.use(((err, _req, res, _next) => {
        seen.push(err);
        res.status(500).json({ error: "no-body-parser" });
      }) satisfies ErrorHandler);
      const url = await serve(app);
      const res = await fetch(`${url}/files/describe`, urlencoded("title=a"));
      expect(res.status).toBe(500);
      expect(seen[0]).toBeInstanceOf(MissingBodyParserError);
      expect(String(seen[0])).toMatch(/express\.urlencoded\(\)/);
    });
  });

  describe("multipart", () => {
    const u = createRouter().middleware<RequestHandler>();
    const upload = (use: RequestHandler[]) =>
      u.mutation({
        method: "post",
        inputFrom: "form",
        use,
        input: z.object({
          title: z.string(),
          tags: queryArray(z.string()).optional(),
          files: queryArray(z.file()).optional(),
        }),
        output: z.object({
          title: z.string(),
          tags: z.array(z.string()),
          files: z.array(
            z.object({ name: z.string(), type: z.string(), text: z.string() }),
          ),
        }),
        handler: async ({ input }) => ({
          title: input.title,
          tags: input.tags ?? [],
          files: await Promise.all(
            (input.files ?? []).map(async (f) => ({
              name: f.name,
              type: f.type,
              text: await f.text(),
            })),
          ),
        }),
      });
    const dest = mkdtempSync(join(tmpdir(), "kasugai-express-"));
    const formidableBody: RequestHandler = (req, _res, next) => {
      formidable({ uploadDir: dest })
        .parse(req)
        .then(async ([fields, files]) => {
          const body: Record<string, unknown> = {};
          const one = (list: unknown[]) => (list.length === 1 ? list[0] : list);
          for (const [name, values] of Object.entries(fields)) {
            body[name] = one(values ?? []);
          }
          for (const [name, list] of Object.entries(files)) {
            body[name] = one(
              await Promise.all(
                (list ?? []).map(
                  async (f) =>
                    new File(
                      [await openAsBlob(f.filepath)],
                      f.originalFilename ?? "",
                      {
                        type: f.mimetype ?? "",
                      },
                    ),
                ),
              ),
            );
          }
          req.body = body;
          next();
        }, next);
    };
    const uploadRoutes = {
      "/memory": upload([multer().any()]),
      "/disk": upload([multer({ dest }).array("files")]),
      "/fields": upload([multer().fields([{ name: "files", maxCount: 2 }])]),
      "/single": upload([multer().single("files")]),
      "/none": upload([multer().none()]),
      "/formidable": upload([formidableBody]),
      "/missing": upload([]),
    };
    let uploadBase = "";
    beforeAll(async () => {
      const app = create();
      app.use(express.json());
      registerRoutes(app, u, uploadRoutes);
      app.use(onError);
      uploadBase = await serve(app);
    });
    afterAll(async () => {
      await rm(dest, { recursive: true, force: true });
    });
    const send = async (
      path: string,
      files: number,
    ): Promise<[number, unknown]> => {
      const form = new FormData();
      form.append("title", "a");
      form.append("tags", "x");
      for (let i = 0; i < files; i++) {
        form.append(
          "files",
          new File([`body ${i}`], `f${i}.txt`, { type: "text/plain" }),
        );
      }
      const res = await fetch(`${uploadBase}${path}`, {
        method: "POST",
        body: form,
      });
      return [res.status, await res.json()];
    };
    const expected = (files: number) => ({
      title: "a",
      tags: ["x"],
      files: Array.from({ length: files }, (_, i) => ({
        name: `f${i}.txt`,
        type: "text/plain",
        text: `body ${i}`,
      })),
    });

    it.each(["/memory", "/disk", "/fields", "/formidable"])(
      "reads fields and files parsed in use (%s)",
      async (path) => {
        expect(await send(path, 2)).toStrictEqual([200, expected(2)]);
        expect(await send(path, 1)).toStrictEqual([200, expected(1)]);
      },
    );

    it("reads req.file from upload.single()", async () => {
      expect(await send("/single", 1)).toStrictEqual([200, expected(1)]);
    });

    it("reads text fields from upload.none()", async () => {
      expect(await send("/none", 0)).toStrictEqual([200, expected(0)]);
    });

    it("throws MissingBodyParserError when no parser is in use", async () => {
      expect(await send("/missing", 1)).toStrictEqual([
        500,
        { error: "no-body-parser" },
      ]);
    });
  });

  it("merges path parameters into the input", async () => {
    const items = createRouter();
    const app = create();
    registerRoutes(app, items, {
      "/items/{itemId}": items.query({
        method: "get",
        input: z.object({ itemId: z.string(), q: z.string().optional() }),
        output: z.object({ itemId: z.string(), q: z.string().nullable() }),
        handler: async ({ input }) => ({
          itemId: input.itemId,
          q: input.q ?? null,
        }),
      }),
    });
    const url = await serve(app);
    const res = await fetch(`${url}/items/i1?q=x`);
    expect([res.status, await res.json()]).toStrictEqual([
      200,
      { itemId: "i1", q: "x" },
    ]);
  });
});

describe("registerRoutes", () => {
  it("throws when no route was made by the given router", () => {
    expect(() => registerRoutes(express(), createRouter(), routes)).toThrow(
      /no route was made by this router/,
    );
  });
});

describe("use", () => {
  const requireUser: express.RequestHandler = (req, res, next) => {
    if (req.header("x-user") === undefined) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    next();
  };
  const m = createRouter().middleware<express.RequestHandler>();
  const guarded = {
    "/guarded": m.query({
      method: "get",
      use: [requireUser],
      input: z.object({ id: z.string() }),
      output: z.object({ id: z.string() }),
      handler: async ({ input }) => input,
    }),
  };
  const servers: { close(): void }[] = [];
  const serve = async (app: ReturnType<typeof express>): Promise<string> => {
    const server = app.listen(0);
    servers.push(server);
    await new Promise((resolve) => server.once("listening", resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  };
  afterAll(() => {
    for (const s of servers) {
      s.close();
    }
  });

  it("runs the route's middleware before input validation", async () => {
    const app = express();
    registerRoutes(app, m, guarded);
    const url = await serve(app);
    expect((await fetch(`${url}/guarded`)).status).toBe(401);
    const res = await fetch(`${url}/guarded?id=1`, {
      headers: { "x-user": "alice" },
    });
    expect([res.status, await res.json()]).toStrictEqual([200, { id: "1" }]);
  });

  it("hands the route's middleware to handlers", async () => {
    const app = express();
    const seen: number[] = [];
    registerRoutes(app, m, guarded, {
      handlers: (e) => {
        seen.push(e.use.length);
        return [...e.use, e.validate, e.handler];
      },
    });
    expect(seen).toStrictEqual([1]);
    const url = await serve(app);
    expect((await fetch(`${url}/guarded?id=1`)).status).toBe(401);
  });

  it("rejects a router whose middleware does not fit the app", () => {
    const other = createRouter().middleware<(x: number) => number>();
    const route = other.query({
      method: "get",
      use: [(x) => x],
      input: z.object({}),
      output: z.object({}),
      handler: async () => ({}),
    });
    const register = (): void =>
      // @ts-expect-error -- (x: number) => number is not Express middleware
      registerRoutes(express(), other, { "/x": route });
    expect(register).toBeTypeOf("function");
  });
});

describe("errors", () => {
  it("MissingBodyParserError is a KasugaiError with its own code", () => {
    const missing = new MissingBodyParserError("express.urlencoded()");
    expect(missing).toBeInstanceOf(KasugaiError);
    expect([missing.code, missing.status]).toStrictEqual([
      "MISSING_BODY_PARSER",
      undefined,
    ]);
  });

  it("registers its code on kasugai's KasugaiErrors", () => {
    expectTypeOf<"MISSING_BODY_PARSER">().toExtend<KasugaiErrorCode>();
    expectTypeOf<
      KasugaiErrors["MISSING_BODY_PARSER"]
    >().toEqualTypeOf<MissingBodyParserError>();
  });
});
