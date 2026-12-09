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
        plugins: [
          {
            name: "operations",
            generate: ({ ir, moduleOf }) => ({
              "operations.json": `${JSON.stringify(
                ir.operations.map((op) => ({
                  path: op.path,
                  method: op.method,
                  pagination: op.pagination,
                  public: moduleOf(op).route.meta.public === true,
                  exports: Object.keys(moduleOf(op).exports),
                })),
                null,
                2,
              )}\n`,
            }),
          },
        ],
        exclude: (_route, { path }) => path.startsWith("/v1/internal/"),
      },
    }),
  ],
  build: { ssr: "src/server.ts", outDir: "../../../../out/vite-app-dist" },
});
