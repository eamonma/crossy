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
  readonly rows: number;
  readonly cols: number;
  readonly symmetry: Symmetry;
  readonly notes: string;
}

export const readSettings = ({
  meta,
  grid,
  rules,
  notes = "",
}: StudioDocument): PuzzleSettings => ({
  title: meta.title,
  byline: meta.byline,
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
  rows,
  cols,
  symmetry,
  notes,
}: PuzzleSettings): Command[] => [
  { type: "setMeta", meta: { title, byline } },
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
