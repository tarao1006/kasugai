import { execFileSync } from "node:child_process";
import { readFile, rm, writeFile } from "node:fs/promises";
import { registerRoutes } from "@kasugaijs/hono";
import { zodAdapter } from "@kasugaijs/zod";
import { Hono } from "hono";
import type { AnyRoute, Router } from "kasugai";
import { createServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiRoutes } from "../index.ts";

const root = new URL("../../../../", import.meta.url).pathname;
const app = new URL("./fixtures/vite-app/", import.meta.url).pathname;
const out = new URL("../../out/vite-app/", import.meta.url).pathname;
const added = `${app}src/routes/users/deleteUser.ts`;
const added2 = `${app}src/routes/users/archiveUser.ts`;
const route = (name: string) =>
  `import { z } from "zod";\nimport { r } from "../../router.ts";\n\n// NOTE: ${name} is added and removed by vite.test.ts in packages/vite.\nexport default r.mutation({ method: "post", input: z.object({ id: z.string() }), output: z.void(), handler: async () => undefined });\n`;
const kasugai = (...args: string[]): [number, string] => {
  try {
    return [
      0,
      execFileSync("node", [`${root}packages/vite/dist/cli.js`, ...args], {
        cwd: app,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }).trim(),
    ];
  } catch (e) {
    const err = e as { status: number; stderr: string };
    return [err.status, err.stderr.trim()];
  }
};
const waitFor = async (f: () => Promise<boolean>) => {
  for (let i = 0; i < 100; i += 1) {
    if (await f()) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};
const operations = async (): Promise<
  Record<
    string,
    { pagination: unknown; public: boolean; exports: string[] } | undefined
  >
> =>
  Object.fromEntries(
    (
      JSON.parse(await readFile(`${out}operations.json`, "utf8")) as {
        path: string;
        pagination: unknown;
        public: boolean;
        exports: string[];
      }[]
    ).map((op) => [op.path, op]),
  );
const clientHas = async (name: string) =>
  (await readFile(`${out}client.gen.ts`, "utf8")).includes(name);

beforeAll(async () => {
  execFileSync(
    "node",
    [
      `${root}node_modules/typescript/bin/tsc`,
      "-b",
      ...["kasugai", "zod", "vite"].map(
        (p) => `${root}packages/${p}/tsconfig.build.json`,
      ),
    ],
    { stdio: "inherit" },
  );
  await rm(out, { recursive: true, force: true });
}, 120_000);
afterAll(async () => {
  await rm(added, { force: true });
  await rm(added2, { force: true });
});

describe("kasugai commands", () => {
  it("check: exits 1 when a check fails", () => {
    const [code, text] = kasugai("check");
    expect(code).toBe(1);
    expect(text).toContain("output.items[].joinedAt (not-json)");
    expect(text).toContain("input.page (not-string)");
    expect(text).toContain("in 4 route(s)");
    expect(text).not.toContain("searchUsers");
  });
  it("gen: writes files and skips unchanged ones", () => {
    expect(kasugai("gen")[1]).toContain(
      "Wrote: client.gen.ts, query.gen.ts, swr.gen.ts, operations.json",
    );
    expect(kasugai("gen")[1]).toMatch(/^Wrote: none/);
  });
  it("gen: passes each operation's route and named exports to generate.plugins", async () => {
    const ops = await operations();
    expect(ops["/v1/users/getUser"]).toMatchObject({
      public: true,
      exports: ["note"],
    });
    expect(ops["/v1/users/listUsers"]).toMatchObject({
      public: false,
      exports: [],
    });
  });
  it("gen: applies generate.pagination to the query options and the IR", async () => {
    const ops = await operations();
    expect(ops["/v1/users/listUsers"]?.pagination).toStrictEqual({
      cursor: "page",
      next: null,
    });
    expect(ops["/v1/users/getUser"]?.pagination).toBeNull();
    const query = await readFile(`${out}query.gen.ts`, "utf8");
    expect(query).toContain(
      'api.users.listUsers(pageParam === undefined ? input : { ...input, ["page"]: pageParam })',
    );
  });
  it("gen: prefixes URLs with basePath and leaves out excluded routes", async () => {
    expect(Object.keys(await operations()).toSorted()).toStrictEqual([
      "/v1/users/getUser",
      "/v1/users/listUsers",
      "/v1/users/searchUsers",
    ]);
    const client = await readFile(`${out}client.gen.ts`, "utf8");
    expect(client).toContain('"/v1/users/getUser"');
    expect(client).not.toContain("health");
  });
  it("gen --check: exits 0 when up to date, 1 after adding a route, and gen regenerates", async () => {
    expect(kasugai("gen", "--check")[0]).toBe(0);
    await writeFile(added, route("deleteUser"));
    expect(kasugai("gen", "--check")[0]).toBe(1);
    expect(kasugai("gen")[0]).toBe(0);
    expect(await clientHas("deleteUser")).toBe(true);
    await rm(added);
    kasugai("gen");
  });
});

describe("Vite plugin", () => {
  it("ignores __tests__ by default, and fails with a reason on another non-route file (_shared.ts)", async () => {
    const server = await createServer({
      root: app,
      configFile: false,
      logLevel: "silent",
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      appType: "custom",
      plugins: [apiRoutes({ schema: zodAdapter, basePath: "/v1" })],
    });
    try {
      await expect(server.ssrLoadModule("virtual:api-routes")).rejects.toThrow(
        /users\/_shared\.ts: the default export is not a route made with createRouter/,
      );
    } finally {
      await server.close();
    }
  });

  it("the virtual module's routes use the generated URLs and excluded routes still run on the server", async () => {
    const server = await createServer({
      root: app,
      configFile: `${app}vite.config.ts`,
      logLevel: "silent",
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      appType: "custom",
    });
    try {
      const mod = (await server.ssrLoadModule("virtual:api-routes")) as {
        basePath: string;
        routes: { path: string; route: AnyRoute }[];
      };
      expect(mod.basePath).toBe("/v1");
      expect(mod.routes.map((i) => i.path).toSorted()).toStrictEqual([
        "/v1/internal/health",
        "/v1/users/getUser",
        "/v1/users/listUsers",
        "/v1/users/searchUsers",
      ]);
      const { r } = (await server.ssrLoadModule("/src/router.ts")) as {
        r: Router<{ public?: boolean }, {}>;
      };
      const hono = new Hono();
      registerRoutes(hono, r, mod.routes);
      expect(
        await (await hono.request("/v1/users/getUser?id=1")).json(),
      ).toStrictEqual({ id: "1", name: "Ada" });
      expect(
        await (await hono.request("/v1/internal/health")).json(),
      ).toStrictEqual({
        ok: true,
      });
    } finally {
      await server.close();
    }
  });

  it("dev server: regenerates when a route is added and when it is removed", async () => {
    // NOTE: Vite turns off file watching inside vitest by default, so server.watch is set explicitly.
    const server = await createServer({
      root: app,
      configFile: `${app}vite.config.ts`,
      logLevel: "silent",
      server: { port: 0, watch: {} },
    });
    await server.listen();
    try {
      expect(await waitFor(async () => !(await clientHas("archiveUser")))).toBe(
        true,
      );
      await new Promise((r) => setTimeout(r, 500));
      await writeFile(added2, route("archiveUser"));
      expect(await waitFor(() => clientHas("archiveUser"))).toBe(true);
      await rm(added2);
      expect(await waitFor(async () => !(await clientHas("archiveUser")))).toBe(
        true,
      );
    } finally {
      await server.close();
    }
  });
});
