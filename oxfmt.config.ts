import { defineConfig } from "oxfmt";

export default defineConfig({
  printWidth: 80,
  semi: true,
  singleQuote: false,
  sortPackageJson: { sortScripts: true },
  sortImports: { newlinesBetween: false },
  sortTailwindcss: {
    stylesheet: "./website/src/styles/globals.css",
    functions: ["cn", "clsx", "twMerge"],
  },
  astro: true,
  ignorePatterns: [
    "**/generated/**",
    "packages/*/out/**",
    "**/dist/**",
    "pnpm-lock.yaml",
    "website/src/content/**",
  ],
});
