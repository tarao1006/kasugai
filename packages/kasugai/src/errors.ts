const errorBrand: unique symbol = Symbol.for("kasugai.error");

import type { KasugaiErrors } from "./index.ts";

export type KasugaiErrorCode = keyof KasugaiErrors;

const isBranded = (
  value: unknown,
): value is { readonly [errorBrand]: true; readonly code: unknown } =>
  typeof value === "object" && value !== null && errorBrand in value;

export class KasugaiError extends Error {
  static readonly kasugaiCode: KasugaiErrorCode | undefined = undefined;

  readonly [errorBrand] = true;
  readonly code: KasugaiErrorCode;
  readonly status: number | undefined;

  constructor(
    code: KasugaiErrorCode,
    message: string,
    options: { status?: number; cause?: unknown } = {},
  ) {
    super(
      message,
      options.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = "KasugaiError";
    this.code = code;
    this.status = options.status;
  }

  static [Symbol.hasInstance](instance: unknown): boolean {
    if (Function.prototype[Symbol.hasInstance].call(this, instance)) {
      return true;
    }
    if (!isBranded(instance)) {
      return false;
    }
    return this.kasugaiCode === undefined || instance.code === this.kasugaiCode;
  }
}
