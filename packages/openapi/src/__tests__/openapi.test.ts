import { readFile, writeFile } from "node:fs/promises";
import { buildIR } from "@kasugaijs/vite/internal";
import { zodAdapter } from "@kasugaijs/zod";
import { type AnyRoute, createRouter, type RouteEntry } from "kasugai";
import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import { routes } from "../../../vite/src/__tests__/fixtures/routes.ts";
import {
  type OpenApiDocument,
  type OpenApiOptions,
  openapi,
  spec,
  type SuccessStatusOf,
} from "../index.ts";

type Module = { route: AnyRoute; exports?: Record<string, unknown> };

const generate = async (
  modules: Record<string, Module>,
  options: OpenApiOptions = { info: { title: "test", version: "0.0.0" } },
): Promise<Record<string, string>> => {
  const table: RouteEntry[] = Object.entries(modules).map(
    ([path, { route }]) => ({
      file: `${path}.ts`,
      segments: path.split("/"),
      route,
    }),
  );
  const ir = buildIR(table, zodAdapter, { basePath: "" });
  return openapi(options).generate({
    ir,
    schema: zodAdapter,
    moduleOf: (op) => {
      const module = modules[op.file.replace(/\.ts$/, "")];
      if (module === undefined) {
        throw new Error(`no module for ${op.file}`);
      }
      return { route: module.route, exports: module.exports ?? {} };
    },
  });
};

const documentOf = async (
  modules: Record<string, Module>,
  options?: OpenApiOptions,
): Promise<OpenApiDocument> =>
  JSON.parse((await generate(modules, options))["openapi.json"] ?? "{}");

const r = createRouter().meta<{ public?: boolean }>();
const Post = z.object({ id: z.string(), title: z.string() });
const getPost = r.query({
  method: "get",
  meta: { public: true },
  input: z.object({ id: z.string() }),
  output: Post,
  handler: async ({ input }) => ({ id: input.id, title: "t" }),
});
const putPost = r.mutation({
  method: "put",
  input: Post,
  output: { 200: Post, 201: Post },
  handler: async ({ input }) => ({ status: 201 as const, body: input }),
});
const deletePost = r.mutation({
  method: "delete",
  input: z.object({ id: z.string() }),
  output: z.void(),
  handler: async () => undefined,
});

describe("openapi()", () => {
  it("matches the stored document for the shared fixture routes (UPDATE=1 rewrites it)", async () => {
    const table: RouteEntry[] = Object.entries(routes).map(([path, route]) => ({
      file: `${path.slice(1)}.ts`,
      segments: path.slice(1).split("/"),
      route,
    }));
    const ir = buildIR(table, zodAdapter, { queryKeyPrefix: () => ["teamId"] });
    const routeOf = new Map(table.map((e) => [e.file, e.route]));
    const files = await openapi({
      info: { title: "servers", version: "0.0.0" },
    }).generate({
      ir,
      schema: zodAdapter,
      moduleOf: (op) => ({ route: routeOf.get(op.file)!, exports: {} }),
    });
    const path = new URL(
      "./fixtures/generated/servers.openapi.json",
      import.meta.url,
    ).pathname;
    if (process.env["UPDATE"] === "1") {
      await writeFile(path, files["openapi.json"] ?? "");
    }
    expect(files["openapi.json"]).toBe(await readFile(path, "utf8"));
  });

  it("writes fileName instead of openapi.json", async () => {
    const files = await generate(
      { "posts/getPost": { route: getPost } },
      { info: { title: "t", version: "1" }, fileName: "api/openapi.json" },
    );
    expect(Object.keys(files)).toStrictEqual(["api/openapi.json"]);
  });

  it("applies operation, then the route's spec, then document", async () => {
    const order: string[] = [];
    const doc = await documentOf(
      {
        "posts/getPost": {
          route: getPost,
          exports: {
            openapi: spec(getPost, (op) => {
              order.push(`spec:${String(op.summary)}`);
              return { ...op, summary: "from spec" };
            }),
          },
        },
      },
      {
        info: { title: "t", version: "1" },
        operation: (op, { route }) => {
          order.push("operation");
          return {
            ...op,
            summary: "from config",
            ...(route.meta.public === true ? { security: [] } : {}),
          };
        },
        document: (d) => {
          order.push(
            `document:${String(d.paths["/posts/getPost"]?.get?.summary)}`,
          );
          return { ...d, servers: [{ url: "https://example.com" }] };
        },
      },
    );
    expect(order).toStrictEqual([
      "operation",
      "spec:from config",
      "document:from spec",
    ]);
    expect(doc.paths["/posts/getPost"]?.get?.security).toStrictEqual([]);
    expect(doc["servers"]).toStrictEqual([{ url: "https://example.com" }]);
  });

  it("merges an object spec: fields replace, responses merge per status and keep content", async () => {
    const doc = await documentOf({
      "posts/putPost": {
        route: putPost,
        exports: {
          openapi: spec(putPost, {
            summary: "Create or replace a post",
            tags: ["blog"],
            deprecated: true,
            "x-owner": "blog-team",
            responses: {
              201: { description: "Created the post" },
              404: { description: "No such post" },
              409: {
                description: "Edited by someone else",
                content: {
                  "application/json": {
                    schema: { type: "object", properties: {} },
                  },
                },
              },
            },
          }),
        },
      },
    });
    const op = doc.paths["/posts/putPost"]?.put;
    expect(op).toMatchObject({
      operationId: "postsPutPost",
      summary: "Create or replace a post",
      tags: ["blog"],
      deprecated: true,
      "x-owner": "blog-team",
    });
    expect(op?.responses["200"]).toMatchObject({ description: "OK" });
    expect(op?.responses["201"]).toMatchObject({
      description: "Created the post",
      content: { "application/json": { schema: { type: "object" } } },
    });
    expect(op?.responses["404"]).toStrictEqual({ description: "No such post" });
    expect(op?.responses["409"]).toMatchObject({
      description: "Edited by someone else",
    });
  });

  it("accepts the default success status of a route without status outputs (204 for void)", async () => {
    const doc = await documentOf({
      "posts/deletePost": {
        route: deletePost,
        exports: {
          openapi: spec(deletePost, {
            responses: { 204: { description: "Deleted" } },
          }),
        },
      },
    });
    expect(doc.paths["/posts/deletePost"]?.delete?.responses).toStrictEqual({
      204: { description: "Deleted" },
    });
  });

  it("rejects a success status the route does not respond with", async () => {
    await expect(
      documentOf({
        "posts/deletePost": {
          route: deletePost,
          exports: {
            openapi: spec(deletePost, {
              responses: { 200: { description: "OK" } },
            }),
          },
        },
      }),
    ).rejects.toThrow(
      "posts/deletePost.ts: the spec has a 200 response, but the route responds with 204",
    );
  });

  it("rejects an error response without a description", async () => {
    await expect(
      documentOf({
        "posts/getPost": {
          route: getPost,
          // @ts-expect-error -- error responses need a description
          exports: { openapi: spec(getPost, { responses: { 404: {} } }) },
        },
      }),
    ).rejects.toThrow(
      "posts/getPost.ts: the spec's 404 response needs a description",
    );
  });

  it("rejects a spec for another route and more than one spec", async () => {
    await expect(
      documentOf({
        "posts/getPost": {
          route: getPost,
          exports: { openapi: spec(putPost, {}) },
        },
      }),
    ).rejects.toThrow(
      "posts/getPost.ts: the spec export (openapi) is for another route than the default export",
    );
    await expect(
      documentOf({
        "posts/getPost": {
          route: getPost,
          exports: { a: spec(getPost, {}), b: spec(getPost, {}) },
        },
      }),
    ).rejects.toThrow("posts/getPost.ts: more than one spec export (a, b)");
  });
});

describe("spec() types", () => {
  it("limits success statuses to the route's status outputs", () => {
    expectTypeOf<SuccessStatusOf<typeof putPost>>().toEqualTypeOf<200 | 201>();
    spec(putPost, {
      responses: { 200: {}, 201: {}, 500: { description: "" } },
    });
    // @ts-expect-error -- putPost does not respond with 204
    spec(putPost, { responses: { 204: {} } });
  });

  it("allows any 2xx/3xx for a single output and rejects other statuses", () => {
    expectTypeOf<200>().toExtend<SuccessStatusOf<typeof getPost>>();
    expectTypeOf<302>().toExtend<SuccessStatusOf<typeof getPost>>();
    expectTypeOf<404>().not.toExtend<SuccessStatusOf<typeof getPost>>();
    // @ts-expect-error -- 600 is not an HTTP status
    spec(getPost, { responses: { 600: { description: "" } } });
    // @ts-expect-error -- parameters come from the input schema
    spec(getPost, { parameters: [] });
  });
});
