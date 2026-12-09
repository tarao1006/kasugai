import { checkRoutes, createRouter, routeTableFromModules } from "kasugai";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { queryArray, zodAdapter } from "../index.ts";

const r = createRouter();
const ok = z.object({ ok: z.boolean() });
const handler = async () => ({}) as never;

const check = (routes: Record<string, unknown>): string[] =>
  checkRoutes(
    routeTableFromModules(
      Object.fromEntries(
        Object.entries(routes).map(([file, route]) => [
          file,
          { default: route },
        ]),
      ),
      "",
    ),
    zodAdapter,
  ).map((i) => `${i.rule}@${i.path}`);

const query = (input: z.ZodType) =>
  check({ "q.ts": r.query({ method: "get", input, output: ok, handler }) });
const form = (input: z.ZodType) =>
  check({
    "f.ts": r.mutation({
      method: "post",
      inputFrom: "form",
      input,
      output: ok,
      handler,
    }),
  });
const body = (input: z.ZodType) =>
  check({ "b.ts": r.mutation({ method: "post", input, output: ok, handler }) });
const output = (out: z.ZodType) =>
  check({
    "o.ts": r.query({
      method: "get",
      input: z.object({}),
      output: out,
      handler,
    }),
  });

const intString = z.codec(z.string().regex(/^\d+$/), z.int(), {
  decode: Number,
  encode: String,
});
const isoDate = z.codec(z.iso.datetime(), z.date(), {
  decode: (s) => new Date(s),
  encode: (d) => d.toISOString(),
});

describe("text inputs (query, form and path)", () => {
  it("rejects types a string never matches", () => {
    expect(
      query(
        z.object({
          n: z.number().optional(),
          i: z.int(),
          b: z.boolean(),
          big: z.bigint(),
          one: z.literal(1),
          num: z.enum({ A: 1, B: 2 }),
          d: z.date(),
          c: z.coerce.number(),
          nn: z.number().nullable(),
          s: z.string(),
          e: z.enum(["a", "b"]),
          word: z.literal("a"),
        }),
      ),
    ).toStrictEqual([
      "not-string@input.n",
      "not-string@input.i",
      "not-string@input.b",
      "not-string@input.big",
      "not-string@input.one",
      "not-string@input.num",
      "not-string@input.d",
      "not-string@input.c",
      "not-string@input.nn",
    ]);
  });

  it("allows codecs and transforms from a string", () => {
    expect(
      query(
        z.object({
          n: intString,
          b: z.stringbool().optional(),
          t: z.string().transform(Number).pipe(z.number()),
          d: z.string().default(""),
        }),
      ),
    ).toStrictEqual([]);
  });

  it("trusts schemas that do not say what they accept", () => {
    expect(
      query(z.object({ a: z.any(), u: z.unknown(), c: z.custom<number>() })),
    ).toStrictEqual([]);
  });

  it("reports preprocess until the wire type is declared", () => {
    const toNumber = z.preprocess((v) => Number(v), z.number());
    expect(query(z.object({ n: toNumber }))).toStrictEqual([
      "not-string@input.n",
    ]);
    expect(
      query(z.object({ n: toNumber.meta({ type: "string" }) })),
    ).toStrictEqual([]);
  });

  it("allows a union when one member takes a string", () => {
    expect(
      query(
        z.object({
          a: z.union([z.number(), z.string()]),
          b: z.union([z.literal(1), z.literal("one")]).optional(),
          c: z.union([z.number(), z.boolean()]),
        }),
      ),
    ).toStrictEqual(["not-string@input.c"]);
  });

  it("rejects plain arrays, not queryArray", () => {
    expect(
      query(
        z.object({
          tags: z.array(z.string()),
          ok: queryArray(z.string()).optional(),
          ids: queryArray(intString),
          nums: z.union([z.string(), z.array(z.number())]),
        }),
      ),
    ).toStrictEqual(["array@input.tags", "not-string@input.nums[]"]);
  });

  it("rejects nested objects, not the root", () => {
    expect(
      query(
        z.object({
          a: z.object({ b: z.string() }),
          r: z.record(z.string(), z.string()),
          s: z.string(),
        }),
      ),
    ).toStrictEqual(["nested@input.a", "nested@input.r"]);
    expect(
      query(
        z.union([
          z.object({ a: z.string() }),
          z.object({ b: z.string() }).and(z.object({ c: z.string() })),
        ]),
      ),
    ).toStrictEqual([]);
  });

  it("allows files and queryArray of files in a form", () => {
    expect(
      form(
        z.object({
          file: z.file(),
          files: queryArray(z.file().max(1024)),
          more: z.array(z.file()),
        }),
      ),
    ).toStrictEqual(["array@input.more"]);
  });
});

describe("JSON body inputs", () => {
  it("rejects types JSON cannot carry", () => {
    expect(
      body(
        z.object({
          at: z.date(),
          n: z.bigint().optional(),
          file: z.file(),
          tags: z.set(z.string()),
          either: z.union([z.date(), z.bigint()]),
        }),
      ),
    ).toStrictEqual([
      "not-json@input.at",
      "not-json@input.n",
      "not-json@input.file",
      "not-json@input.tags",
      "not-json@input.either|0",
      "not-json@input.either|1",
    ]);
  });

  it("allows codecs, coerce, custom, transforms and unions with a JSON member", () => {
    expect(
      body(
        z.object({
          at: isoDate,
          n: z.coerce.number(),
          big: z.coerce.bigint(),
          c: z.custom<string>((v) => typeof v === "string"),
          s: z.string().transform((v) => v.trim()),
          d: z.string().default("x"),
          either: z.union([z.date(), z.string()]),
          u: z.undefined(),
          nested: z.object({ deep: z.array(z.object({ x: z.number() })) }),
        }),
      ),
    ).toStrictEqual([]);
  });
});

describe("outputs", () => {
  it("rejects types JSON cannot carry", () => {
    expect(
      output(
        z.object({
          at: z.date(),
          n: z.bigint(),
          c: z.coerce.bigint(),
          items: z.array(z.object({ at: z.date() })),
          either: z.union([z.string(), z.date()]),
          maybe: z.date().nullable(),
        }),
      ),
    ).toStrictEqual([
      "not-json@output.at",
      "not-json@output.n",
      "not-json@output.c",
      "not-json@output.items[].at",
      "not-json@output.either|1",
      "not-json@output.maybe",
    ]);
  });

  it("allows codecs, transforms, defaults, recursion and no body", () => {
    const node: z.ZodType = z.lazy(() =>
      z.object({ name: z.string(), children: z.array(node) }),
    );
    expect(
      output(
        z.object({
          at: isoDate,
          s: z.string().transform((v) => v.length),
          d: z.string().default("x"),
          tree: node,
        }),
      ),
    ).toStrictEqual([]);
    expect(output(z.void())).toStrictEqual([]);
  });
});
