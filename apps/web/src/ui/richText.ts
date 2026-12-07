// A sentence with a control or a styled span inside it is one catalog message, split at its args
// (docs/design/copy-catalog.md §8): the vote's proposal with the name styled apart, the
// spectator's sign-in line with a button at each provider. The message is formatted with a marker
// in place of each arg and split there, so the translator owns the word order and the caller
// renders its control in each gap. The values never pass through the format: a display name that
// happens to hold a marker is placed as an element afterwards and cannot split anything.

/** One piece of a split message: text to render as is, or the gap where an arg's control goes. */
export type RichPart<K extends string> =
  { readonly text: string } | { readonly arg: K };

// U+0000 is a control character, never copy, so no catalog message holds one; the values, which
// might (user text), are never formatted.
const MARK = "\u0000";
const SPLIT = new RegExp(`${MARK}(\\d+)${MARK}`);

/** The message `format` produces, split at each of `names`, in the message's own order. Empty text
 * between two args, or at either end, is dropped. */
export function richParts<K extends string>(
  format: (args: Record<K, string>) => string,
  names: readonly K[],
): RichPart<K>[] {
  const markers = Object.fromEntries(
    names.map((name, i) => [name, `${MARK}${i}${MARK}`]),
  ) as Record<K, string>;
  // split() with a capture group alternates text and the captured index.
  const pieces = format(markers).split(SPLIT);
  const parts: RichPart<K>[] = [];
  pieces.forEach((piece, i) => {
    if (i % 2 === 1) {
      const name = names[Number(piece)];
      if (name !== undefined) parts.push({ arg: name });
    } else if (piece !== "") {
      parts.push({ text: piece });
    }
  });
  return parts;
}
