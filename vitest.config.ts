import { defineConfig } from "vitest/config";

export default defineConfig({
  ssr: { resolve: { conditions: ["@kasugaijs/source"] } },
  test: {
    include: ["packages/*/src/**/__tests__/**/*.test.ts"],
    testTimeout: 30_000,
  },
});
