// The grid being asked for an entry: until it has one, a press names an entry and does not move the
// cursor. Whoever asks keeps the keyboard, and hands on the keys that choose an entry in the grid, so
// they are the grid's own keys. Beside the store, like the grid's input: what asks is in a panel.
import type { Direction } from "@crossy/engine";
import { runKeys } from "@crossy/typing";
import type { KeyInput } from "@crossy/typing";
import { createSource } from "../source";
import type { MutableSource, Source } from "../source";
import { DEFAULT_NAVIGATION_PREFS } from "@crossy/engine";
import type { NavigationPrefs } from "@crossy/engine";
import type { EntryView, Place, StudioStore } from "../contracts";
import { studioKeys } from "./keys";

export interface Aim {
  readonly square: number;
  readonly direction: Direction;
}
export interface AskedEntry {
  /** The entry it is asked for, which is never the answer. */
  readonly by: EntryView;
  /** Keys choose too. Without this only a press does, and every key is the asker's. */
  readonly keys: boolean;
  /** Where the keys have got to. */
  readonly aim: Aim | null;
  /** The entry chosen, and the one that crosses it there when the press could as well have meant
   * that. */
  readonly take: (entry: EntryView, or: EntryView | null) => void;
}
/** What was named by a press that could have meant another entry. */
export interface NamedEntry {
  readonly entry: EntryView;
  readonly or: EntryView;
  /** Put the other's name in the place of the first. */
  readonly swap: () => void;
}

export interface EntryAsk {
  readonly now: Source<AskedEntry | null>;
  ask(asked: Omit<AskedEntry, "aim">): void;
  end(): void;
  press(square: number): void;
  /** True when the key was one that chooses. */
  key(e: KeyInput, prefs?: NavigationPrefs): boolean;
  /** The pointer has moved: where it is says more than where the keys had got to. */
  pointed(): void;
  /** A command wants the clue in hand to ask, once its field is on the page. */
  readonly wanted: MutableSource<boolean>;
  readonly named: MutableSource<NamedEntry | null>;
}

const samePlace = (a: Place, b: Place): boolean =>
  a.dir === b.dir && a.row === b.row && a.col === b.col;

/** The entry a press means: the one that starts in the square when only one does, else the one that
 * runs the way the asker's does. */
export function entryPressed(
  entries: readonly EntryView[],
  square: number,
  by: EntryView,
): { readonly entry: EntryView; readonly or: EntryView | null } | null {
  const here = entries.filter(
    (e) => e.squares.includes(square) && !samePlace(e, by),
  );
  const starting = here.filter(({ squares }) => squares[0] === square);
  if (starting.length === 1) return { entry: starting[0]!, or: null };
  const entry = here.find(({ dir }) => dir === by.dir) ?? here[0];
  if (entry === undefined) return null;
  return { entry, or: here.find((e) => e !== entry) ?? null };
}

/** The entry the keys have got to. */
export function entryAimed(
  entries: readonly EntryView[],
  { square, direction }: Aim,
  by: EntryView,
): EntryView | null {
  const here = entries.filter(
    (e) => e.squares.includes(square) && !samePlace(e, by),
  );
  return here.find(({ dir }) => dir === direction) ?? here[0] ?? null;
}

const CHOOSES = /^(Arrow(Up|Down|Left|Right)|Tab|Home|End| )$/;

const asks = new WeakMap<StudioStore["session"], EntryAsk>();
/** The one of an open puzzle. */
export function entryAsk(studio: StudioStore): EntryAsk {
  const known = asks.get(studio.session);
  if (known !== undefined) return known;
  const made = createEntryAsk(studio);
  asks.set(studio.session, made);
  return made;
}

function createEntryAsk(studio: StudioStore): EntryAsk {
  const now = createSource<AskedEntry | null>(null);
  const named = createSource<NamedEntry | null>(null);
  const end = (): void => now.set(null);
  const move = (
    asked: AskedEntry,
    e: KeyInput,
    prefs: NavigationPrefs,
  ): void => {
    const { slices } = studio.read().view;
    const session = studio.session.read();
    const from = asked.aim ?? {
      square: session.cursor,
      direction: asked.by.dir,
    };
    const intents = runKeys(
      studioKeys,
      {
        slices,
        session: {
          ...session,
          cursor: from.square,
          direction: from.direction,
          area: null,
          trying: null,
        },
        rebus: null,
        editable: false,
        prefs,
        repeat: false,
      },
      e,
    );
    const to = intents?.findLast((intent) => intent.type === "move");
    if (to === undefined) return;
    const direction = to.direction ?? from.direction;
    now.set({ ...asked, aim: { square: to.to, direction } });
  };
  return {
    now,
    named,
    wanted: createSource(false),
    end,
    ask(asked) {
      named.set(null);
      if (studio.session.read().area !== null)
        studio.session.set({ area: null });
      now.set({ ...asked, aim: null });
    },
    pointed() {
      const asked = now.read();
      if (asked?.aim != null) now.set({ ...asked, aim: null });
    },
    press(square) {
      const asked = now.read();
      if (asked === null) return;
      const { entries } = studio.read().view;
      const found = entryPressed(entries, square, asked.by);
      if (found === null) return;
      end();
      asked.take(found.entry, found.or);
    },
    key(e, prefs = DEFAULT_NAVIGATION_PREFS) {
      const asked = now.read();
      if (asked === null || e.metaKey || e.ctrlKey || e.altKey) return false;
      if (e.key === "Escape") {
        end();
        return true;
      }
      if (!asked.keys) return false;
      if (e.key === "Enter") {
        const { entries } = studio.read().view;
        const entry = asked.aim && entryAimed(entries, asked.aim, asked.by);
        if (entry === null) return true;
        end();
        asked.take(entry, null);
        return true;
      }
      if (!CHOOSES.test(e.key) || (e.shiftKey && e.key !== "Tab")) return false;
      move(asked, e, prefs);
      return true;
    },
  };
}
