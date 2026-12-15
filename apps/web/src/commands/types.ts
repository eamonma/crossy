// What a command is: plain data a surface hands the command menu. The menu lists, filters and
// runs; it decides nothing. A command's gate (`when`), its disabled state and its hint come from
// the contributing surface's own derivations, and `run` calls that surface's existing handler.
import type { ReactNode } from "react";

/** A heading the menu groups rows under. Lower `rank` lists first; the game's group is 0. */
export interface CommandGroup {
  id: string;
  heading: string;
  rank: number;
}

/** What every row shares, a top-level command or a row on a nested page. */
interface CommandRow {
  /** Unique within its list. */
  id: string;
  /** Verb first, from the copy catalog. */
  label: string;
  /** Searched, never shown. */
  keywords?: readonly string[];
  /** A short quiet note at the row's end, such as the squares left. */
  hint?: string;
  /** Shortcut text shown at the row's end, such as ⌘B. */
  shortcut?: string;
  icon?: ReactNode;
  /** Shows the row's check mark: the current choice. */
  checked?: boolean;
  /** Listed but not runnable; the hint says why. */
  disabled?: boolean;
}

/** A row on a nested page: a clue, a person. `tag` leads it in mono, such as 14A. */
export interface PageItem extends CommandRow {
  tag?: string;
  run: () => void;
}

/**
 * A page's own search. cmdk calls it with the row's value, the search and the row's keywords
 * and lists rows scoring above 0, highest first. Absent, cmdk's default fuzzy match runs.
 */
export type CommandFilter = (
  value: string,
  search: string,
  keywords?: string[],
) => number;

/** A nested page a command opens: Go to clue's clues, Go to a person's people, a room folder. */
export interface CommandPage {
  id: string;
  placeholder: string;
  items: readonly PageItem[];
  filter?: CommandFilter;
  /**
   * Its rows also answer a search typed on the first page, listed under the opening command's
   * group, and only while something is typed: a folder of rooms stays one row at rest but a
   * room inside it is still found by name. Row ids must be unique across the first page.
   */
  searchable?: boolean;
}

interface CommandBase extends CommandRow {
  group: CommandGroup;
  /** The surface's gate. False leaves the command out of the menu entirely. */
  when?: boolean;
  /**
   * Called each time the menu opens with this command in it, to start work `run` will need. A
   * browser gives a key press a short window to open a share sheet, too short for a request.
   */
  prepare?: () => void;
}

/** A command either runs its surface's handler or opens a nested page. */
export type Command =
  | (CommandBase & { run: () => void; page?: never })
  | (CommandBase & { page: CommandPage; run?: never });
