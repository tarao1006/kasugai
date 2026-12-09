export type JsonSchema = {
  $ref?: string;
  $defs?: Record<string, JsonSchema>;
  $schema?: string;
  $id?: string;
  id?: string;
  type?: string | string[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean | JsonSchema;
  items?: JsonSchema | JsonSchema[] | boolean;
  prefixItems?: JsonSchema[];
  enum?: unknown[];
  const?: unknown;
  anyOf?: JsonSchema[];
  oneOf?: JsonSchema[];
  allOf?: JsonSchema[];
  format?: string;
  default?: unknown;
  description?: string;
  [key: string]: unknown;
};
export type Schema = JsonSchema;

export const refPrefix = "#/components/schemas/";

export const decodedKey = "x-kasugai-decoded";

export const unrepresentableKey = "x-kasugai-unrepresentable";

export type ConvertRoot = {
  key: string;
  schema: unknown;
  role: "input" | "output";
};

export type Converted = {
  roots: Record<string, Schema | null>;
  components: Record<string, Schema>;
  unrepresentable: Record<string, number>;
};
