import { describe, expect, expectTypeOf, it } from "vitest";
import { KasugaiError, type KasugaiErrorCode, OutputError } from "../index.ts";

const fromAnotherCopy = (code: string): Error =>
  Object.assign(new Error("from another copy"), {
    [Symbol.for("kasugai.error")]: true,
    code,
  });

describe("KasugaiError", () => {
  it("is the base class of OutputError", () => {
    const err = new OutputError([{ message: "x" }]);
    expect(err).toBeInstanceOf(KasugaiError);
    expect(err).toBeInstanceOf(OutputError);
    expect(err).toBeInstanceOf(Error);
    expect([err.code, err.status, err.name]).toStrictEqual([
      "OUTPUT_MISMATCH",
      undefined,
      "OutputError",
    ]);
  });

  it("recognizes errors from another copy of kasugai", () => {
    const output = fromAnotherCopy("OUTPUT_MISMATCH");
    expect(output instanceof KasugaiError).toBe(true);
    expect(output instanceof OutputError).toBe(true);
  });

  it("tells subclasses apart by code", () => {
    const other = fromAnotherCopy("MISSING_BODY_PARSER");
    expect(other instanceof KasugaiError).toBe(true);
    expect(other instanceof OutputError).toBe(false);
  });

  it("does not recognize other errors", () => {
    expect(new Error("x") instanceof KasugaiError).toBe(false);
    expect({ code: "OUTPUT_MISMATCH" } instanceof OutputError).toBe(false);
  });

  it("types code with the registered codes", () => {
    expectTypeOf<"OUTPUT_MISMATCH">().toExtend<KasugaiErrorCode>();
    expectTypeOf(new OutputError([]).code).toEqualTypeOf<"OUTPUT_MISMATCH">();
  });
});
