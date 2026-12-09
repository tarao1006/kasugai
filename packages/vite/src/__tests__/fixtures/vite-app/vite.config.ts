import { apiRoutes } from "@kasugaijs/vite";
import { zodAdapter } from "@kasugaijs/zod";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    apiRoutes({
      schema: zodAdapter,
      routesDir: "src/routes",
      basePath: "/v1",
      ignore: ["**/*.test.ts", "**/__tests__/**", "**/_*.ts"],
      check: { dev: "warn", build: "error" },
      generate: {
        outDir: "../../../../out/vite-app",
        swr: true,
        pagination: (route) =>
          route.meta.paged === true ? { cursor: "page" } : undefined,
        openapi: {
          info: { title: "vite-app", version: "0.0.0" },
          operation: (route) =>
            route.meta.public === true ? { security: [] } : {},
        },
        exclude: (_route, { path }) => path.startsWith("/v1/internal/"),
      },
    }),
  ],
  build: { ssr: "src/server.ts", outDir: "../../../../out/vite-app-dist" },
});
