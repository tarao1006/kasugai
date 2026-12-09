import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import {
  type AnyRoute,
  type CheckLevel,
  checkRoutes,
  defaultBasePath,
  formatIssues,
  normalizeBasePath,
  type RouteEntry,
  type RouteIssue,
  routeTableFromModules,
  type RuleLevels,
  type SchemaAdapter,
} from "kasugai/internal";
import type { Plugin, ViteDevServer } from "vite";
import { createServer } from "vite";
import { type EmitClientOptions, emitClient } from "./codegen/emit/client.ts";
import { emitSwr } from "./codegen/emit/swr.ts";
import {
  type ApiIR,
  buildIR,
  type Operation,
  type PaginationSpec,
} from "./codegen/ir.ts";

export type { ApiIR, Operation, PaginationSpec };
export type { Schema } from "./codegen/ir.ts";

export type { CheckLevel, RuleLevels };
export type CheckOptions = {
  dev?: CheckLevel;
  build?: CheckLevel;
  rules?: RuleLevels;
};
export type RouteModule = {
  route: AnyRoute;
  exports: Readonly<Record<string, unknown>>;
};
export type GenerateContext = {
  ir: ApiIR;
  schema: SchemaAdapter;
  moduleOf: (op: Operation) => RouteModule;
};
export type GeneratePlugin = {
  name: string;
  generate: (
    context: GenerateContext,
  ) => Record<string, string> | Promise<Record<string, string>>;
};
export type GenerateOptions = {
  outDir: string;
  queryKeyPrefix?: (route: AnyRoute) => string[];
  pagination?: (route: AnyRoute) => PaginationSpec | null | undefined;
  client?: EmitClientOptions;
  tanstackQuery?: boolean;
  swr?: boolean;
  plugins?: GeneratePlugin[];
  exclude?: (route: AnyRoute, where: { path: string; file: string }) => boolean;
  dev?: boolean;
};
export type ApiRoutesOptions = {
  schema: SchemaAdapter;
  routesDir?: string;
  ignore?: string[];
  basePath?: string;
  fileNameInPath?: boolean;
  check?: CheckOptions;
  generate?: GenerateOptions;
};

export const virtualId = "virtual:api-routes";
const resolvedId = `\0${virtualId}`;
export const pluginName = "api-routes";

export type ResolvedRoutesOptions = {
  routesDir: string;
  ignore: string[];
  basePath: string;
  fileNameInPath: boolean;
};

export const routesOptions = (
  options: ApiRoutesOptions,
): ResolvedRoutesOptions => ({
  routesDir: (options.routesDir ?? "src/routes").replace(/\/$/, ""),
  ignore: options.ignore ?? ["**/*.test.ts", "**/__tests__/**"],
  basePath: normalizeBasePath(options.basePath ?? defaultBasePath),
  fileNameInPath: options.fileNameInPath ?? true,
});

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isModules = (
  value: unknown,
): value is Record<string, Record<string, unknown>> =>
  isObject(value) && Object.values(value).every(isObject);

export async function loadRoutes(server: ViteDevServer): Promise<{
  table: RouteEntry[];
  exportsOf: (file: string) => Readonly<Record<string, unknown>>;
}> {
  const mod: Record<string, unknown> = await server.ssrLoadModule(virtualId);
  const { modules, prefix } = mod;
  if (typeof prefix !== "string" || !isModules(modules)) {
    throw new Error(`api-routes: ${virtualId} has an unexpected shape`);
  }
  const byFile = new Map(
    Object.entries(modules).map(([file, { default: _, ...rest }]) => [
      file.startsWith(prefix) ? file.slice(prefix.length) : file,
      rest,
    ]),
  );
  return {
    table: routeTableFromModules(modules, prefix),
    exportsOf: (file) => byFile.get(file) ?? {},
  };
}

export async function loadTable(server: ViteDevServer): Promise<RouteEntry[]> {
  return (await loadRoutes(server)).table;
}

export async function renderFiles(
  server: ViteDevServer,
  options: ApiRoutesOptions,
): Promise<Record<string, string>> {
  const generate = options.generate;
  if (generate === undefined) {
    throw new Error("api-routes: the generate option is missing");
  }
  const { table, exportsOf } = await loadRoutes(server);
  const ir = buildIR(table, options.schema, {
    basePath: routesOptions(options).basePath,
    fileNameInPath: routesOptions(options).fileNameInPath,
    queryKeyPrefix: generate.queryKeyPrefix,
    pagination: generate.pagination,
    exclude: generate.exclude,
  });
  const { client, query } = emitClient(ir, generate.client);
  const files: Record<string, string> = {
    "client.gen.ts": client,
    ...(generate.tanstackQuery === false ? {} : { "query.gen.ts": query }),
    ...(generate.swr === true ? { "swr.gen.ts": emitSwr(ir) } : {}),
  };
  const routeByFile = new Map(table.map((entry) => [entry.file, entry.route]));
  const context: GenerateContext = {
    ir,
    schema: options.schema,
    moduleOf: (op) => {
      const route = routeByFile.get(op.file);
      if (route === undefined) {
        throw new Error(`api-routes: no route module for ${op.file}`);
      }
      return { route, exports: exportsOf(op.file) };
    },
  };
  const owners = new Map(
    Object.keys(files).map((name) => [name, "api-routes"]),
  );
  for (const plugin of generate.plugins ?? []) {
    // oxlint-disable-next-line no-await-in-loop
    for (const [name, text] of Object.entries(await plugin.generate(context))) {
      const owner = owners.get(name);
      if (owner !== undefined) {
        throw new Error(
          `api-routes: ${plugin.name} and ${owner} both generate ${name}`,
        );
      }
      owners.set(name, plugin.name);
      files[name] = text;
    }
  }
  return files;
}

export type GenerateResult = {
  outDir: string;
  written: string[];
  unchanged: string[];
};

export async function generateFiles(
  server: ViteDevServer,
  options: ApiRoutesOptions,
  dryRun = false,
): Promise<GenerateResult> {
  const root = server.config.root;
  const generate = options.generate;
  if (generate === undefined) {
    throw new Error("api-routes: the generate option is missing");
  }
  const outDir = resolve(root, generate.outDir);
  const routesDir = resolve(root, routesOptions(options).routesDir);
  if (!relative(routesDir, outDir).startsWith("..")) {
    throw new Error(
      `api-routes: generate.outDir (${outDir}) inside routesDir would trigger a rebuild on every write`,
    );
  }
  const files = await renderFiles(server, options);
  const results = await Promise.all(
    Object.entries(files).map(async ([name, text]) => {
      const file = resolve(outDir, name);
      const before = await readFile(file, "utf8").catch(() => undefined);
      if (before === text) {
        return { name, changed: false };
      }
      if (!dryRun) {
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, text);
      }
      return { name, changed: true };
    }),
  );
  return {
    outDir,
    written: results.filter((r) => r.changed).map((r) => r.name),
    unchanged: results.filter((r) => !r.changed).map((r) => r.name),
  };
}

const bySeverity = (
  issues: RouteIssue[],
): { errors: RouteIssue[]; warnings: RouteIssue[] } => ({
  errors: issues.filter((i) => i.severity === "error"),
  warnings: issues.filter((i) => i.severity === "warn"),
});

const issueText = (issues: RouteIssue[]): string =>
  `api-routes: ${issues.length} issue(s)\n${formatIssues(issues)}`;

export function apiRoutes(options: ApiRoutesOptions): Plugin {
  const { routesDir, basePath, fileNameInPath, ignore } =
    routesOptions(options);
  const globs = [
    `/${routesDir}/**/*.ts`,
    ...ignore.map((p) => `!/${routesDir}/${p.replace(/^\.?\//, "")}`),
  ];
  const dev = options.check?.dev ?? "warn";
  const build = options.check?.build ?? "error";
  const generateInDev =
    options.generate !== undefined && options.generate.dev !== false;
  return {
    name: pluginName,
    api: { options },
    resolveId: (id) => (id === virtualId ? resolvedId : undefined),
    load: (id) =>
      id === resolvedId
        ? [
            `import { routeList, routeTableFromModules } from "kasugai";`,
            `export const prefix = "/${routesDir}/";`,
            `export const basePath = ${JSON.stringify(basePath)};`,
            `export const modules = import.meta.glob(${JSON.stringify(globs)}, { eager: true });`,
            `export const routes = routeList(routeTableFromModules(modules, prefix), { basePath, fileNameInPath: ${JSON.stringify(fileNameInPath)} });`,
            "",
          ].join("\n")
        : undefined,
    configureServer(server) {
      if (dev === "off" && !generateInDev) {
        return;
      }
      if (server.config.server.watch === null) {
        return;
      }
      const logger = server.config.logger;
      const runCheck = async () => {
        if (dev === "off") {
          return;
        }
        const { errors, warnings } = bySeverity(
          checkRoutes(await loadTable(server), options.schema, {
            level: dev,
            rules: options.check?.rules,
          }),
        );
        if (errors.length === 0 && warnings.length === 0) {
          return logger.info("api-routes: no issues", { timestamp: true });
        }
        if (errors.length > 0) {
          logger.error(issueText(errors), { timestamp: true });
        }
        if (warnings.length > 0) {
          logger.warn(issueText(warnings), { timestamp: true });
        }
      };
      const runGenerate = async () => {
        const { written } = await generateFiles(server, options);
        if (written.length > 0) {
          logger.info(`api-routes: wrote ${written.join(", ")}`, {
            timestamp: true,
          });
        }
      };
      const start = () => {
        run().catch((e: unknown) => {
          logger.error(`api-routes: check or generate failed: ${String(e)}`, {
            timestamp: true,
          });
        });
      };
      let running: Promise<void> | undefined;
      let again = false;
      const run = async (): Promise<void> => {
        if (running !== undefined) {
          again = true;
          return running;
        }
        running = (async () => {
          do {
            again = false;
            try {
              if (dev !== "off") {
                // oxlint-disable-next-line no-await-in-loop
                await runCheck();
              }
              if (generateInDev) {
                // oxlint-disable-next-line no-await-in-loop
                await runGenerate();
              }
            } catch (e) {
              logger.error(
                `api-routes: check or generate failed: ${String(e)}`,
                { timestamp: true },
              );
            }
          } while (again);
        })().finally(() => (running = undefined));
        return running;
      };
      server.watcher.on("all", (_event, file) => {
        if (!file.includes(`/${routesDir}/`)) {
          return;
        }
        const m = server.moduleGraph.getModuleById(resolvedId);
        if (m !== undefined) {
          server.moduleGraph.invalidateModule(m);
        }
        server.moduleGraph.onFileChange(file);
        start();
      });
      // NOTE: Vite has no httpServer in middlewareMode, so listening never fires.
      if (server.httpServer === null) {
        start();
      } else {
        server.httpServer.once("listening", start);
      }
    },
    async buildStart() {
      if (build === "off" || this.meta.watchMode) {
        return;
      }
      // NOTE: Vite cannot ssrLoadModule during a build.
      const server = await createServer({
        configFile: false,
        root: process.cwd(),
        logLevel: "silent",
        server: { middlewareMode: true, hmr: false, ws: false },
        appType: "custom",
        plugins: [
          apiRoutes({
            ...options,
            check: { dev: "off", build: "off" },
            generate: undefined,
          }),
        ],
      });
      try {
        const { errors, warnings } = bySeverity(
          checkRoutes(await loadTable(server), options.schema, {
            level: build,
            rules: options.check?.rules,
          }),
        );
        if (warnings.length > 0) {
          this.warn(issueText(warnings));
        }
        if (errors.length > 0) {
          this.error(issueText(errors));
        }
      } finally {
        await server.close();
      }
    },
  };
}
