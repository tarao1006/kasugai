import { queryArray } from "@kasugaijs/zod";
import { z } from "zod";
import { r } from "../../router.ts";

export default r.query({
  method: "get",
  input: z.object({ tags: queryArray(z.string()) }),
  output: z.object({ tags: z.array(z.string()) }),
  handler: async ({ input }) => input,
});
