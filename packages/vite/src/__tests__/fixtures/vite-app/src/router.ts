import { createRouter } from "kasugai";

export const r = createRouter().meta<{ public?: boolean; paged?: boolean }>();
