// Names in a list, by the catalog's list keys (docs/design/copy-catalog.md, section 8), as the web's
// `joinList` joins them.
import { Copy } from "@crossy/copy/studio";

const { list } = Copy.common;

export function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2)
    return list.two({ first: items[0]!, second: items[1]! });
  const rest = items
    .slice(0, -1)
    .reduceRight((acc, first) => list.series({ first, rest: acc }));
  return list.last({ rest, last: items.at(-1)! });
}
