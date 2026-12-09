#!/usr/bin/env node
import { checkRoutes, formatIssues } from "kasugai";
import { createServer } from "vite";
import {
  type ApiRoutesOptions,
  generateFiles,
  loadTable,
  pluginName,
} from "./plugin.ts";

const hasOptions = (api: unknown): api is { options: ApiRoutesOptions } =>
  typeof api === "object" && api !== null && "options" in api;
const listOr = (names: string[]) =>
  names.length === 0 ? "none" : names.join(", ");

const [command, ...flags] = process.argv.slice(2);
if (command !== "check" && command !== "gen") {
  console.error("Usage: kasugai check | kasugai gen [--check]");
  process.exit(2);
}
const server = await createServer({
  logLevel: "error",
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: "custom",
});
try {
  const plugin = server.config.plugins.find((p) => p.name === pluginName);
  if (plugin === undefined) {
    throw new Error("apiRoutes() is not in vite.config.ts");
  }
  const api: unknown = plugin.api;
  if (!hasOptions(api)) {
    throw new Error("Cannot read the apiRoutes() options");
  }
  const { options } = api;
  if (command === "check") {
    const table = await loadTable(server);
    const issues = checkRoutes(table, options.schema, {
      rules: options.check?.rules,
    });
    const errors = issues.filter((i) => i.severity === "error");
    const warnings = issues.filter((i) => i.severity === "warn");
    if (warnings.length > 0) {
      console.warn(
        `${warnings.length} warning(s) in ${table.length} route(s)\n${formatIssues(warnings)}`,
      );
    }
    if (errors.length > 0) {
      console.error(
        `${errors.length} issue(s) in ${table.length} route(s)\n${formatIssues(errors)}`,
      );
      process.exitCode = 1;
    } else if (warnings.length === 0) {
      console.log(`No issues in ${table.length} route(s)`);
    }
  } else {
    const dryRun = flags.includes("--check");
    const { outDir, written, unchanged } = await generateFiles(
      server,
      options,
      dryRun,
    );
    if (dryRun && written.length > 0) {
      console.error(
        `Generated files are out of date (${written.join(", ")}). Run kasugai gen (${outDir})`,
      );
      process.exitCode = 1;
    } else if (dryRun) {
      console.log(
        `Generated files are up to date (${unchanged.length} file(s))`,
      );
    } else {
      console.log(
        `Wrote: ${listOr(written)} / unchanged: ${listOr(unchanged)} (${outDir})`,
      );
    }
  }
} finally {
  await server.close();
}
