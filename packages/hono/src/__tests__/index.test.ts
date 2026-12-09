import { queryArray } from "@kasugaijs/zod";
import { Hono as Hono5, type MiddlewareHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import { Hono as Hono4 } from "hono4";
import { createRouter, OutputError } from "kasugai";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { registerRoutes } from "../index.ts";
import { type Ctx, r, routes } from "./routes.ts";

const versions: [string, typeof Hono5][] = [
  ["Hono 5", Hono5],
  ["Hono 4", Hono4 as unknown as typeof Hono5],
];

describe.each(versions)("%s", (_name, Hono) => {
  const errorBody = (err: unknown): [400 | 500, { error: string }] => {
    if (err instanceof OutputError) {
      return [500, { error: "output" }];
    }
    if (err instanceof HTTPException && err.status === 400) {
      return [400, { error: "malformed" }];
    }
    return [500, { error: "internal" }];
  };

  const appOf = (): Hono5<{ Variables: Ctx }> => {
    const app = new Hono5<{ Variables: Ctx }>();
    app.use(async (c, next) => {
      c.set("user", "alice");
      await next();
    });
    registerRoutes(app, r, routes);
    app.onError((err, c) => {
      const [status, body] = errorBody(err);
      return c.json(body, status);
    });
    return app;
  };

  const app = appOf();

  const call = async (
    path: string,
    init?: RequestInit,
  ): Promise<[number, unknown]> => {
    const res = await app.fetch(new Request(`http://localhost${path}`, init));
    return [res.status, res.status === 204 ? null : await res.json()];
  };

  const post = (
    body: string,
    contentType = "application/json",
  ): RequestInit => ({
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

  describe("Hono responses", () => {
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

    it("throws a 400 HTTPException for malformed JSON", async () => {
      expect(await call("/users/updateUser", post(`{"id":`))).toStrictEqual([
        400,
        { error: "malformed" },
      ]);
    });

    it("returns 204 when the output has no body", async () => {
      expect(await call("/users/deleteUser", post(`{"id":"1"}`))).toStrictEqual(
        [204, null],
      );
    });

    it("passes errors thrown by the handler to onError", async () => {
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

    it("passes the Variables set by middleware as ctx", async () => {
      expect(await call("/debug/whoami")).toStrictEqual([
        200,
        { user: "alice" },
      ]);
    });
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
          files: queryArray(z.file()).optional(),
        }),
        output: z.object({
          title: z.string(),
          tags: z.array(z.string()),
          files: z.array(z.string()),
        }),
        handler: async ({ input }) => ({
          title: input.title,
          tags: input.tags ?? [],
          files: (input.files ?? []).map((file) => `${file.name}:${file.size}`),
        }),
      }),
    };
    const formApp = new Hono();
    registerRoutes(formApp, f, formRoutes);
    formApp.onError((err, c) => {
      const [status, body] = errorBody(err);
      return c.json(body, status);
    });
    const send = async (init: RequestInit): Promise<[number, unknown]> => {
      const res = await formApp.request("/files/describe", init);
      return [res.status, await res.json()];
    };
    const multipart = (files: string[], tags: string[]): RequestInit => {
      const form = new FormData();
      form.append("title", "a");
      for (const tag of tags) {
        form.append("tags", tag);
      }
      for (const name of files) {
        form.append("files", new File([name], name));
      }
      return { method: "POST", body: form };
    };

    it("reads a urlencoded body", async () => {
      expect(
        await send({
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: "title=a&tags=x&tags=y",
        }),
      ).toStrictEqual([200, { title: "a", tags: ["x", "y"], files: [] }]);
    });

    it("reads fields and files from a multipart body, one or several", async () => {
      expect(await send(multipart(["a.txt"], ["x"]))).toStrictEqual([
        200,
        { title: "a", tags: ["x"], files: ["a.txt:5"] },
      ]);
      expect(await send(multipart(["a.txt", "bb.txt"], []))).toStrictEqual([
        200,
        { title: "a", tags: [], files: ["a.txt:5", "bb.txt:6"] },
      ]);
    });

    it("validates a body of another content type as {}", async () => {
      const [status] = await send(post(`{"title":"a"}`));
      expect(status).toBe(400);
    });

    it("throws a 400 HTTPException for malformed form data", async () => {
      expect(
        await send({
          method: "POST",
          headers: { "content-type": "multipart/form-data; boundary=x" },
          body: "not multipart",
        }),
      ).toStrictEqual([400, { error: "malformed" }]);
    });
  });

  describe("path parameters", () => {
    const items = createRouter();
    const itemRoutes = {
      "/items/{itemId}": items.query({
        method: "get",
        input: z.object({ itemId: z.string(), q: z.string().optional() }),
        output: z.object({ itemId: z.string(), q: z.string().nullable() }),
        handler: async ({ input }) => ({
          itemId: input.itemId,
          q: input.q ?? null,
        }),
      }),
    };
    const itemApp = new Hono();
    registerRoutes(itemApp, items, itemRoutes);

    it("merges path parameters into the input", async () => {
      const res = await itemApp.request("/items/i1?q=x");
      expect([res.status, await res.json()]).toStrictEqual([
        200,
        { itemId: "i1", q: "x" },
      ]);
    });
  });

  describe("registerRoutes", () => {
    const a = createRouter();
    const b = createRouter();
    const mixed = {
      "/a": a.query({
        method: "get",
        input: z.object({}),
        output: z.object({ from: z.string() }),
        handler: async () => ({ from: "a" }),
      }),
      "/b": b.query({
        method: "get",
        input: z.object({}),
        output: z.object({ from: z.string() }),
        handler: async () => ({ from: "b" }),
      }),
    };

    it("registers only the routes made by the given router", async () => {
      const only = new Hono();
      registerRoutes(only, a, mixed);
      expect(await (await only.request("/a")).json()).toStrictEqual({
        from: "a",
      });
      expect((await only.request("/b")).status).toBe(404);
    });

    it("throws when no route was made by the given router", () => {
      expect(() => registerRoutes(new Hono(), createRouter(), mixed)).toThrow(
        /no route was made by this router/,
      );
    });
  });

  describe("use", () => {
    const requireUser: MiddlewareHandler = async (c, next) => {
      if (c.req.header("x-user") === undefined) {
        return c.json({ error: "unauthorized" }, 401);
      }
      await next();
      return undefined;
    };
    const m = createRouter().middleware<MiddlewareHandler>();
    const guarded = {
      "/guarded": m.query({
        method: "get",
        use: [requireUser],
        input: z.object({ id: z.string() }),
        output: z.object({ id: z.string() }),
        handler: async ({ input }) => input,
      }),
    };

    it("runs the route's middleware before input validation", async () => {
      const guardedApp = new Hono();
      registerRoutes(guardedApp, m, guarded);
      expect((await guardedApp.request("/guarded")).status).toBe(401);
      const res = await guardedApp.request("/guarded?id=1", {
        headers: { "x-user": "alice" },
      });
      expect([res.status, await res.json()]).toStrictEqual([200, { id: "1" }]);
    });

    it("hands the route's middleware to handlers", async () => {
      const guardedApp = new Hono();
      const seen: number[] = [];
      registerRoutes(guardedApp, m, guarded, {
        handlers: (e) => {
          seen.push(e.use.length);
          return [...e.use, e.validate, e.handler];
        },
      });
      expect(seen).toStrictEqual([1]);
      expect((await guardedApp.request("/guarded?id=1")).status).toBe(401);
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
        // @ts-expect-error -- (x: number) => number is not Hono middleware
        registerRoutes(new Hono(), other, { "/x": route });
      expect(register).toBeTypeOf("function");
    });
  });
});
