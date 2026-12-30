// What crosses to an app and back is text. A search's trace is numbers by the thousand, which JSON
// writes as an object with a key for each, so those are lists here.
interface Numbers {
  readonly i32: number[];
}
const isNumbers = (value: unknown): value is Numbers =>
  typeof value === "object" &&
  value !== null &&
  Array.isArray((value as Partial<Numbers>).i32);

export const write = (value: unknown): string =>
  JSON.stringify(value, (_, part: unknown) =>
    part instanceof Int32Array
      ? ({ i32: Array.from(part) } satisfies Numbers)
      : part,
  );
export const read = (text: string): unknown =>
  JSON.parse(text, (_, part: unknown) =>
    isNumbers(part) ? Int32Array.from(part.i32) : part,
  );
