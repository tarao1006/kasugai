declare module "virtual:api-routes" {
  import type { RouteListItem } from "kasugai";

  export const prefix: string;
  export const basePath: string;
  export const modules: Record<string, Record<string, unknown>>;
  export const routes: RouteListItem[];
}
