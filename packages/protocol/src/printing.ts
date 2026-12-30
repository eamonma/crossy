// Where a room says its puzzle came from, and who is offered Print (PROTOCOL.md section 12, "Where the
// puzzle came from, and who may print it"). Pinned by vectors/printing/from.json. Facts about a puzzle's
// origin, and nothing about its solution (INV-6).

export interface PuzzleFrom {
  /** Made here; taken from a publisher's page; or nobody can tell, as of a file. */
  readonly kind: "crossy" | "publisher" | "unknown";
  /** A name to print on the page, or null when Crossy holds none. */
  readonly publisher: string | null;
  /** Whether the reader is the person who added the puzzle to Crossy. */
  readonly addedByYou: boolean;
}

/** The formats the browser extension reads off a publisher's page, and the outlet, where a format is one
 * outlet's. */
const OUTLETS: ReadonlyMap<unknown, string | null> = new Map([
  ["nyt", "The New York Times"],
  ["guardian", "The Guardian"],
  ["amuselabs", null],
  ["cells-words", null],
]);
const MADE_HERE: readonly unknown[] = ["studio", "slop"];

/** What the view says to `reader` of a stored puzzle. `source` is the row's own, whatever is in it. */
export function puzzleFromOf(row: {
  readonly source: unknown;
  /** The document's own name for its publisher. */
  readonly publisher: string | null;
  readonly addedBy: string | null;
  readonly reader: string;
}): PuzzleFrom {
  const { kind, format } = (row.source ?? {}) as {
    readonly kind?: unknown;
    readonly format?: unknown;
  };
  return {
    kind: MADE_HERE.includes(kind)
      ? "crossy"
      : kind === "upload" && OUTLETS.has(format)
        ? "publisher"
        : "unknown",
    publisher: row.publisher ?? OUTLETS.get(format) ?? null,
    addedByYou: row.addedBy === row.reader,
  };
}

/** Whether a client offers Print. A server that does not say where the puzzle came from is not guessed at. */
export const offersPrint = (from: PuzzleFrom | null | undefined): boolean =>
  from != null && (from.kind === "crossy" || from.addedByYou);
