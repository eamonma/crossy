// What a file in vectors/ says of behaviour, as one short line that changes when the behaviour does and not
// when the file is formatted, explained or put in another order.
import { createHash } from "node:crypto";

/** What a file or a case says to its reader, and no implementation reads. */
const NOTES = new Set(["purpose", "name", "note", "notes", "why"]);

export function behaviourOf(file: unknown): string {
  const said = Array.isArray(file)
    ? casesOf(file)
    : typeof file === "object" && file !== null
      ? without(file, (value) =>
          Array.isArray(value) ? casesOf(value) : value,
        )
      : file;
  return createHash("sha256").update(stable(said)).digest("hex").slice(0, 12);
}

/** Cases stand in no order. What happens inside one does. */
const casesOf = (cases: readonly unknown[]): readonly string[] =>
  cases
    .map((one) =>
      stable(
        typeof one === "object" && one !== null && !Array.isArray(one)
          ? without(one, (value) => value)
          : one,
      ),
    )
    .sort();

const without = (
  from: object,
  then: (value: unknown) => unknown,
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(from)
      .filter(([field]) => !NOTES.has(field))
      .map(([field, value]) => [field, then(value)]),
  );

/** JSON with every object's fields in one order. */
const stable = (value: unknown): string =>
  JSON.stringify(value, (_field, inner: unknown) =>
    typeof inner === "object" && inner !== null && !Array.isArray(inner)
      ? Object.fromEntries(
          Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : inner,
  );
