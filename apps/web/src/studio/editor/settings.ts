// What the settings box shows and saves. Pure but for the store it is handed.
import type {
  Command,
  StudioDocument,
  StudioStore,
  Symmetry,
} from "../contracts";

export interface PuzzleSettings {
  readonly title: string;
  readonly byline: string;
  readonly copyright: string;
  /** What is said to whoever solves the puzzle. */
  readonly blurb: string;
  /** The names that came in with a file are the maker's. */
  readonly mine: boolean;
  readonly rows: number;
  readonly cols: number;
  readonly symmetry: Symmetry;
  readonly notes: string;
}

/** Whether a name is still the one that came in with a file, with these lines in place of the puzzle's. */
export const hasFileName = (
  { meta }: Pick<StudioDocument, "meta">,
  { byline, copyright }: Pick<PuzzleSettings, "byline" | "copyright">,
): boolean =>
  (meta.bylineFrom !== undefined && byline === meta.byline) ||
  (meta.copyrightFrom !== undefined && copyright === meta.copyright);

export const readSettings = ({
  meta,
  grid,
  rules,
  notes = "",
}: StudioDocument): PuzzleSettings => ({
  title: meta.title,
  byline: meta.byline,
  copyright: meta.copyright ?? "",
  blurb: meta.blurb ?? "",
  mine: false,
  rows: grid.rows,
  cols: grid.cols,
  symmetry: rules.symmetry,
  notes,
});

/** What a grid of this size leaves out: squares go from the right and the bottom. */
export function cutBy(
  { grid }: Pick<StudioDocument, "grid">,
  { rows, cols }: Pick<PuzzleSettings, "rows" | "cols">,
): { letters: number; locked: number; blacks: number } {
  const cut = grid.squares.filter(
    (_, i) => Math.floor(i / grid.cols) >= rows || i % grid.cols >= cols,
  );
  const lettered = cut.flatMap((square) =>
    square.kind === "open" && square.fill !== undefined ? [square] : [],
  );
  return {
    letters: lettered.length,
    locked: lettered.filter((square) => square.locked === true).length,
    blacks: cut.filter((square) => square.kind === "block").length,
  };
}

export const settingsCommands = ({
  title,
  byline,
  copyright,
  blurb,
  mine,
  rows,
  cols,
  symmetry,
  notes,
}: PuzzleSettings): Command[] => [
  { type: "setMeta", meta: { title, byline, copyright, blurb } },
  ...(mine ? [{ type: "ownNames" } as const] : []),
  { type: "resize", rows, cols },
  { type: "setRule", rules: { symmetry } },
  { type: "setNotes", notes },
];

let saves = 0;
/** One undo step, whatever changed. */
export function saveSettings(
  studio: Pick<StudioStore, "run">,
  settings: PuzzleSettings,
): void {
  const join = `settings ${++saves}`;
  for (const command of settingsCommands(settings))
    studio.run(command, { join });
}
