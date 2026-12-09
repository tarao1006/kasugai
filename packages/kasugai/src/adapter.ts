import type { ConvertRoot, Converted } from "./json-schema.ts";

export type SchemaAdapter = {
  vendor: string;
  convert: (roots: ConvertRoot[]) => Converted;
};
