import { registerRoutes } from "@kasugaijs/hono";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { createApiClient } from "./fixtures/generated/servers/client.gen.ts";
import { type Ctx, r, routes } from "./fixtures/routes.ts";

const api = new Hono<{ Variables: Ctx }>();
api.use(async (c, next) => {
  c.set("user", "alice");
  await next();
});
registerRoutes(api, r, routes);
const app = new Hono().route("/api", api);

const client = createApiClient({
  baseUrl: "http://localhost",
  fetch: async (input, init) => app.fetch(new Request(input, init)),
});

describe("generated client against the server", () => {
  it("sends decoded values of codecs in the query as text", async () => {
    await expect(
      client.users.getUser({ id: "1", limit: 5 }),
    ).resolves.toMatchObject({ limit: 5 });
    await expect(
      client.users.searchUsers({ page: 2, active: true }),
    ).resolves.toStrictEqual({ ids: [] });
  });

  it("still accepts the wire format", async () => {
    await expect(
      client.users.getUser({ id: "1", limit: "5" }),
    ).resolves.toMatchObject({ limit: 5 });
  });

  it("sends decoded values and files in a form", async () => {
    const avatar = new File(["png"], "a.png", { type: "image/png" });
    await expect(
      client.users.uploadAvatar({ id: "u1", size: 64, avatar }),
    ).resolves.toStrictEqual({ url: "/avatars/u1", extras: [] });
  });

  it("sends one or several files to queryArray", async () => {
    const avatar = new File(["png"], "a.png", { type: "image/png" });
    const a = new File(["a"], "a.txt");
    const b = new File(["b"], "b.txt");
    await expect(
      client.users.uploadAvatar({ id: "u1", avatar, extras: a }),
    ).resolves.toMatchObject({ extras: ["a.txt"] });
    await expect(
      client.users.uploadAvatar({ id: "u1", avatar, extras: [a, b] }),
    ).resolves.toMatchObject({ extras: ["a.txt", "b.txt"] });
  });
});
