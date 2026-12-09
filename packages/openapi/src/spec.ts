import type { AnyRoute, Route } from "kasugai";
import type { OpenApiOperation } from "./emit.ts";

type Digit = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
type ToNumber<S> = S extends `${infer N extends number}` ? N : never;
type StatusRange<Head extends number> = ToNumber<`${Head}${Digit}${Digit}`>;

export type SuccessStatus = StatusRange<2> | StatusRange<3>;
export type ErrorStatus = StatusRange<4> | StatusRange<5>;

export type SuccessStatusOf<R> =
  // oxlint-disable-next-line typescript/no-explicit-any
  R extends Route<any, any, any, infer O>
    ? O extends { readonly "~standard": unknown }
      ? SuccessStatus
      : keyof O & number
    : never;

export type ResponseObject = {
  description?: string;
  headers?: Record<string, unknown>;
  content?: Record<string, Record<string, unknown>>;
  links?: Record<string, unknown>;
  [extension: `x-${string}`]: unknown;
};

export type SpecResponses<S extends number> = Partial<
  Record<S, ResponseObject>
> &
  Partial<Record<ErrorStatus, ResponseObject & { description: string }>>;

export type OperationSpec<S extends number = SuccessStatus> = {
  summary?: string;
  description?: string;
  tags?: string[];
  security?: Record<string, string[]>[];
  deprecated?: boolean;
  externalDocs?: { url: string; description?: string };
  responses?: SpecResponses<S>;
  [extension: `x-${string}`]: unknown;
};

export type OperationTransform = (
  operation: OpenApiOperation,
) => OpenApiOperation;

const specBrand: unique symbol = Symbol.for("kasugaijs.openapi.spec");

export type Spec = {
  readonly [specBrand]: true;
  readonly route: AnyRoute;
  readonly patch: OperationSpec<number> | OperationTransform;
};

export function spec<R extends AnyRoute>(
  route: R,
  patch: OperationSpec<SuccessStatusOf<R>> | OperationTransform,
): Spec {
  return { [specBrand]: true, route, patch };
}

export const isSpec = (value: unknown): value is Spec =>
  typeof value === "object" && value !== null && specBrand in value;
