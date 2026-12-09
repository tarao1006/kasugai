import { z } from "zod";
import { r } from "../../router.ts";
import { defaultName } from "./_shared.ts";

export default r.query({
  method: "get",
  meta: { public: true },
  input: z.object({ id: z.string() }),
  output: z.object({ id: z.string(), name: z.string() }),
  handler: async ({ input }) => ({ id: input.id, name: defaultName }),
});

export const note = "named exports reach generate.plugins";
