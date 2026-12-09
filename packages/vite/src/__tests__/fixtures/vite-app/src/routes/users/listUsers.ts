import { z } from "zod";
import { r } from "../../router.ts";

export default r.query({
  method: "get",
  meta: { paged: true },
  input: z.object({ page: z.coerce.number().optional() }),
  output: z.object({
    items: z.array(
      z.object({
        id: z.string(),
        joinedAt: z.date(),
      }),
    ),
  }),
  handler: async () => ({ items: [] }),
});
