import { z } from "zod";

type Wire<W extends z.ZodType> = z.ZodUnion<readonly [W, z.ZodArray<W>]>;

const isFileSchema = (item: z.ZodType): boolean =>
  item._zod.def.type === "file";

export function queryArray<T extends z.ZodType<unknown, string>>(
  item: T,
): z.ZodCodec<Wire<z.ZodString>, z.ZodArray<T>>;
export function queryArray<T extends z.ZodFile>(
  item: T,
): z.ZodCodec<Wire<T>, z.ZodArray<T>>;
export function queryArray(
  item: z.ZodType,
): z.ZodCodec<Wire<z.ZodType>, z.ZodArray> {
  const wire = isFileSchema(item) ? item : z.string();
  return z.codec(z.union([wire, z.array(wire)]), z.array(item), {
    decode: (v) => (Array.isArray(v) ? v : [v]),
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    encode: (v) => v as (string | File)[],
  });
}
