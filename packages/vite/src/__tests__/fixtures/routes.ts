import { queryArray } from "@kasugaijs/zod";
import { createRouter } from "kasugai";
import { z } from "zod";

export type Ctx = { user: string };
export const r = createRouter().context<Ctx>();
const isoDate = z.codec(z.iso.datetime(), z.date(), {
  decode: (s) => new Date(s),
  encode: (d) => d.toISOString(),
});
const intString = z.codec(z.string().regex(/^\d+$/), z.int(), {
  decode: Number,
  encode: String,
});

export const routes = {
  "/users/getUser": r.query({
    method: "get",
    input: z.object({
      id: z.string(),
      limit: intString.optional(),
      tags: queryArray(z.string()).optional(),
    }),
    output: z.object({
      id: z.string(),
      at: isoDate,
      limit: z.int().nullable(),
      tags: z.array(z.string()),
    }),
    handler: async ({ input }) => ({
      id: input.id,
      at: new Date("2026-11-29T00:00:00Z"),
      limit: input.limit ?? null,
      tags: input.tags ?? [],
    }),
  }),
  "/users/listUsers": r.query({
    method: "get",
    input: z.object({ cursor: z.string().optional() }),
    output: z.object({
      items: z.array(z.string()),
      nextCursor: z.string().nullable(),
    }),
    handler: async ({ input }) => {
      const all = ["u1", "u2", "u3"];
      const i = input.cursor === undefined ? 0 : all.indexOf(input.cursor);
      return { items: [all[i]!], nextCursor: all[i + 1] ?? null };
    },
  }),
  "/users/updateUser": r.mutation({
    method: "post",
    input: z.object({ id: z.string(), name: z.string() }),
    output: z.object({ id: z.string(), name: z.string() }),
    handler: async ({ input }) => input,
  }),
  "/users/deleteUser": r.mutation({
    method: "post",
    input: z.object({ id: z.string() }),
    output: z.void(),
    handler: async () => undefined,
  }),
  "/users/searchUsers": r.query({
    method: "get",
    input: z.object({
      active: z.stringbool().optional(),
      page: intString,
    }),
    output: z.object({ ids: z.array(z.string()) }),
    handler: async () => ({ ids: [] }),
  }),
  "/users/uploadAvatar": r.mutation({
    method: "post",
    inputFrom: "form",
    input: z.object({
      id: z.string(),
      size: intString.optional(),
      avatar: z.file().mime(["image/png", "image/jpeg"]),
      extras: queryArray(z.file().max(1024)).optional(),
    }),
    output: z.object({ url: z.string(), extras: z.array(z.string()) }),
    handler: async ({ input }) => ({
      url: `/avatars/${input.id}`,
      extras: (input.extras ?? []).map((f) => f.name),
    }),
  }),
  "/users/renameUser": r.mutation({
    method: "post",
    input: z.object({ id: z.string(), count: intString }),
    output: z.void(),
    handler: async () => undefined,
  }),
  "/debug/boom": r.query({
    method: "get",
    input: z.object({}),
    output: z.object({}),
    handler: async () => {
      throw new Error("boom");
    },
  }),
  "/debug/badOutput": r.query({
    method: "get",
    input: z.object({}),
    output: z.object({ n: z.int() }),
    handler: async () => ({ n: "x" }) as unknown as { n: number },
  }),
  "/debug/whoami": r.query({
    method: "get",
    input: z.object({}),
    output: z.object({ user: z.string() }),
    handler: async ({ ctx }) => ({ user: ctx.user }),
  }),
};
