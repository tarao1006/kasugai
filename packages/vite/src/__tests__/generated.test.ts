import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { zodAdapter } from "@kasugaijs/zod";
import type { RouteEntry } from "kasugai";
import { describe, expect, it } from "vitest";
import { buildIR, emitClient, emitOpenApi, emitSwr } from "../internal.ts";
import { routes } from "./fixtures/routes.ts";

const storedGenerated = async (
  dir: string,
  files: Record<string, string>,
): Promise<Record<string, string | undefined>> => {
  const stored: Record<string, string | undefined> = {};
  for (const [name, text] of Object.entries(files)) {
    const path = new URL(`./fixtures/generated/${dir}/${name}`, import.meta.url)
      .pathname;
    if (process.env["UPDATE"] === "1") {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, text);
    }
    stored[name] = await readFile(path, "utf8").catch(() => undefined);
  }
  return stored;
};

const table: RouteEntry[] = Object.entries(routes).map(([path, route]) => ({
  file: `${path.slice(1)}.ts`,
  segments: path.slice(1).split("/"),
  route,
}));

describe("generated files", () => {
  it("match the stored output (UPDATE=1 rewrites them)", async () => {
    const ir = buildIR(table, zodAdapter, {
      queryKeyPrefix: () => ["teamId"],
    });
    const { client, query } = emitClient(ir);
    const files = {
      "client.gen.ts": client,
      "query.gen.ts": query,
      "swr.gen.ts": emitSwr(ir),
      "openapi.json": `${JSON.stringify(emitOpenApi(ir, { info: { title: "servers", version: "0.0.0" } }), null, 2)}\n`,
    };
    expect(await storedGenerated("servers", files)).toStrictEqual(files);
  });
});
