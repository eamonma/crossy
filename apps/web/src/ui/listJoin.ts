// Lists of names, joined with the catalog's list keys (docs/design/copy-catalog.md §8): two take
// common.list.two; three or more fold all but the last right to left with common.list.series,
// then add the last with common.list.last ("Ana, Ben, and Cleo"). A locale-aware list formatter
// (Intl.ListFormat) is a later decision, taken with translations.
import { Copy } from "@crossy/copy/web";

export function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2)
    return Copy.common.list.two({ first: items[0]!, second: items[1]! });
  const head = items.slice(0, -1);
  const rest = head.reduceRight((acc, first) =>
    Copy.common.list.series({ first, rest: acc }),
  );
  return Copy.common.list.last({ rest, last: items[items.length - 1]! });
}

/** A spoken run of parts, every one joined with common.list.series and no last word: "54 Across,
 * 50 Down". The web's CopyList.series (iOS). */
export function joinSeries(parts: readonly string[]): string {
  if (parts.length === 0) return "";
  return parts.reduceRight((rest, first) =>
    Copy.common.list.series({ first, rest }),
  );
}
