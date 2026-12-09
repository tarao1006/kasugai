import type { StandardSchemaV1 } from "@standard-schema/spec";
import { describe, expect, expectTypeOf, it } from "vitest";
import { createRouter } from "../index.ts";

const empty: StandardSchemaV1<{}, {}> = {
  "~standard": {
    version: 1,
    vendor: "test",
    validate: () => ({ value: {} }),
  },
};
const handler = async () => ({});

type Middleware = (next: () => void) => void;
const middleware: Middleware = (next) => next();

describe("use", () => {
  it("is empty when a route lists no middleware", () => {
    const route = createRouter().query({
      method: "get",
      input: empty,
      output: empty,
      handler,
    });
    expect(route.use).toStrictEqual([]);
  });

  it("keeps the middleware a route lists", () => {
    const route = createRouter()
      .middleware<Middleware>()
      .query({
        method: "get",
        use: [middleware],
        input: empty,
        output: empty,
        handler,
      });
    expect(route.use).toStrictEqual([middleware]);
  });

  it("is only on routers that declare a middleware type", () => {
    const define = (): unknown =>
      createRouter().query({
        method: "get",
        // @ts-expect-error -- the router did not declare .middleware<M>()
        use: [middleware],
        input: empty,
        output: empty,
        handler,
      });
    expect(define).toBeTypeOf("function");
  });

  it("takes only the declared middleware type", () => {
    const r = createRouter().middleware<Middleware>();
    const define = (): unknown =>
      r.mutation({
        method: "post",
        // @ts-expect-error -- a number is not the declared middleware
        use: [1],
        input: empty,
        output: empty,
        handler,
      });
    expect(define).toBeTypeOf("function");
  });

  it("keeps the middleware type through context and meta", () => {
    const route = createRouter()
      .middleware<Middleware>()
      .context<{ user: string }>()
      .meta<{ public?: boolean }>()
      .query({
        method: "get",
        use: [middleware],
        input: empty,
        output: empty,
        handler,
      });
    expectTypeOf(route.meta).toEqualTypeOf<{ public?: boolean }>();
    expect(route.use).toHaveLength(1);
  });
});
