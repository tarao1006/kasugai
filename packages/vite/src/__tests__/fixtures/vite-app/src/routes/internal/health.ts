import { z } from "zod";
import { r } from "../../router.ts";

export default r.query({
  method: "get",
  input: z.object({}),
  output: z.object({ ok: z.boolean() }),
  handler: async () => ({ ok: true }),
});
