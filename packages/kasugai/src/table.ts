import {
  type AnyRoute,
  isRoute,
  type Route,
  type Router,
  routerKey,
} from "./route.ts";

export type RouteEntry = { segments: string[]; file: string; route: AnyRoute };

const routeOf = (file: string, value: unknown): AnyRoute => {
  if (!isRoute(value)) {
    throw new Error(
      `${file}: the default export is not a route made with createRouter`,
    );
  }
  return value;
};

export function routeTableFromModules(
  modules: Record<string, Record<string, unknown>>,
  prefix: string,
): RouteEntry[] {
  return Object.entries(modules)
    .map(([file, mod]) => {
      const rel = file.startsWith(prefix) ? file.slice(prefix.length) : file;
      return {
        file: rel,
        segments: rel.replace(/\.ts$/, "").split("/"),
        route: routeOf(rel, mod.default),
      };
    })
    .toSorted((a, b) => a.file.localeCompare(b.file));
}

export const defaultBasePath = "/api";

export type PathOptions = { basePath?: string; fileNameInPath?: boolean };

export function normalizeBasePath(basePath: string): string {
  const trimmed = basePath.replace(/\/+$/, "");
  if (trimmed === "") {
    return "";
  }
  if (!trimmed.startsWith("/")) {
    throw new Error(`basePath must start with "/" ("${basePath}")`);
  }
  return trimmed;
}

const paramOf = (segment: string): string | undefined =>
  /^\[([A-Za-z_][A-Za-z0-9_]*)\]$/.exec(segment)?.[1];

const checkFileName = (entry: RouteEntry): void => {
  if (paramOf(entry.segments.at(-1) ?? "") !== undefined) {
    throw new Error(
      `${entry.file}: the file name is the operation name and cannot be [...]. Put path parameters in directory names`,
    );
  }
};

export const pathParamsOf = (entry: RouteEntry): string[] => {
  checkFileName(entry);
  return entry.segments.flatMap((s) => paramOf(s) ?? []);
};

export const nameSegmentsOf = (entry: RouteEntry): string[] =>
  entry.segments.filter((s) => paramOf(s) === undefined);

export const urlPathOf = (
  entry: RouteEntry,
  options: PathOptions = {},
): string => {
  checkFileName(entry);
  const base = normalizeBasePath(options.basePath ?? defaultBasePath);
  const segments =
    options.fileNameInPath === false
      ? entry.segments.slice(0, -1)
      : entry.segments;
  const path = segments
    .map((s) => (paramOf(s) === undefined ? s : `{${paramOf(s)}}`))
    .join("/");
  if (path !== "") {
    return `${base}/${path}`;
  }
  return base === "" ? "/" : base;
};

export const operationIdOf = (entry: RouteEntry): string =>
  nameSegmentsOf(entry)
    .map((s, i) => (i === 0 ? s : s.charAt(0).toUpperCase() + s.slice(1)))
    .join("");

export function assertUniqueRoutes(
  list: { path: string; method: string; file: string }[],
): void {
  const seen = new Map<string, string>();
  for (const { path, method, file } of list) {
    const key = `${method.toUpperCase()} ${path.replace(/\{[^}]+\}/g, "{}")}`;
    const other = seen.get(key);
    if (other !== undefined) {
      throw new Error(
        `${file} and ${other} have the same method and URL (${method.toUpperCase()} ${path})`,
      );
    }
    seen.set(key, file);
  }
}

export type RouteListItem = { path: string; route: AnyRoute };

export function routeList(
  table: RouteEntry[],
  options: PathOptions = {},
): RouteListItem[] {
  const list = table.map((entry) => ({
    path: urlPathOf(entry, options),
    route: entry.route,
    method: entry.route.method,
    file: entry.file,
  }));
  assertUniqueRoutes(list);
  return list.map(({ path, route }) => ({ path, route }));
}

export const toColonPath = (path: string): string =>
  path.replace(/\{([^}]+)\}/g, ":$1");

export type RoutesInput<Meta, Ctx> =
  | Record<string, Route<Meta, Ctx>>
  | readonly { path: string; route: Route<Meta, Ctx> }[];

const isRouteArray = <Meta, Ctx>(
  routes: RoutesInput<Meta, Ctx>,
): routes is readonly { path: string; route: Route<Meta, Ctx> }[] =>
  Array.isArray(routes);

export const toRouteList = <Meta, Ctx>(
  routes: RoutesInput<Meta, Ctx>,
): { path: string; route: Route<Meta, Ctx> }[] =>
  isRouteArray(routes)
    ? [...routes]
    : Object.entries(routes).map(([path, route]) => ({ path, route }));

export type RouteItem<Meta, Ctx> = { path: string; route: Route<Meta, Ctx> };

export function routesOf<Meta, Ctx, U = never>(
  router: Router<Meta, Ctx, U>,
  routes: RoutesInput<unknown, unknown>,
): RouteItem<Meta, Ctx>[] {
  const isOwn = (
    item: RouteItem<unknown, unknown>,
  ): item is RouteItem<Meta, Ctx> =>
    item.route[routerKey] === router[routerKey];
  const own = toRouteList(routes).filter(isOwn);
  if (own.length === 0) {
    throw new Error(
      "kasugai: no route was made by this router. Pass the router that made the routes, and check that its module is not loaded twice",
    );
  }
  return own;
}
