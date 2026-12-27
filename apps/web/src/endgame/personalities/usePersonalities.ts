// What everyone was like, as a finished room's page holds it (design/post-game/PERSONALITIES.md):
// the reader's own and everyone else's, whether everyone's is open, and whose squares the board lights.
// Endgame.tsx keeps the one state; the panel (Personalities.tsx) sets it and the boards read it.
//
// The light is one person's at a time, however it was asked for: whoever the mouse is on, else whoever's
// place round the board was pressed (around/), else whoever was pressed in the sentence. The last press
// has it, so a chair takes the light from a part and a part from a chair. Just after the ceremony it is
// the reader's own. It lasts only while the room rests on its finished board: a person who plays, steps
// or opens a word comes back to the board as it rests (`release`).
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { usePageQuiet } from "../pageQuiet";
import type { SaidPersonality } from "./reader";
import { tell } from "./sentence";
import type { Told } from "./sentence";

/** One person's squares, lit in their colour. */
export interface Light {
  readonly userId: string;
  readonly color: string;
  readonly cells: ReadonlySet<number>;
}

/** Somebody's place round the board, pressed while the board is stepped back (around/). */
export interface Placed {
  readonly userId: string;
  readonly cells: ReadonlySet<number>;
}

/** The light as the boards read it. */
export interface Lighting {
  readonly light: Light | null;
  /** Whose place is pressed: the board goes to its finish to show their squares. */
  readonly chair: string | null;
  /** Put the board back, and whoever's place was pressed with it. */
  readonly release: () => void;
}

export const NO_LIGHT: Lighting = {
  light: null,
  chair: null,
  release: () => {},
};
/** Given in every finished room, one with nothing to say about anyone included. */
export const LightContext = createContext<Lighting>(NO_LIGHT);
export const useLight = (): Lighting => useContext(LightContext);

export interface PersonalitiesView extends Told {
  readonly tonight: boolean;
  readonly open: boolean;
  /** Whoever was pressed, or null: the board as it rests. */
  readonly pressed: string | null;
  readonly toggle: () => void;
  readonly press: (userId: string) => void;
  readonly point: (userId: string | null) => void;
}

export const PersonalitiesContext = createContext<PersonalitiesView | null>(
  null,
);

/** What to say, or null: a room with none, one whose ceremony is not over, or a page kept quiet while
 * a TV plays the room. */
export function usePersonalities(): PersonalitiesView | null {
  const view = useContext(PersonalitiesContext);
  return usePageQuiet() ? null : view;
}

export function usePersonalitiesState({
  people,
  self,
  owners,
  colorOf,
  tonight,
  live,
  picked = null,
  onTaken,
}: {
  people: readonly SaidPersonality[];
  self: string | null;
  /** Who placed each square, or null while it is not known: then nobody's can be lit. */
  owners: ReadonlyMap<number, string> | null;
  colorOf: (userId: string) => string;
  tonight: boolean;
  /** This page saw the finish land, so its reader's own squares are lit once the ceremony is over. */
  live: boolean;
  picked?: Placed | null;
  /** The light went from whoever's place was pressed. */
  onTaken?: (() => void) | undefined;
}): { view: PersonalitiesView | null; lighting: Lighting } {
  const told = useMemo(() => tell(people, self), [people, self]);
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const [pointed, setPointed] = useState<string | null>(null);
  const chair = picked?.userId ?? null;
  const pressed =
    chair ??
    (chosen !== undefined ? chosen : live ? (told.mine?.userId ?? null) : null);

  // A chair takes the light for good: put back, it leaves the board at rest.
  useLayoutEffect(() => {
    if (chair !== null) setChosen(null);
  }, [chair]);

  const toggle = useCallback(() => {
    setOpen((o) => !o);
    setPointed(null);
  }, []);
  const choose = useCallback(
    (userId: string | null) => {
      setChosen(userId);
      setPointed(null);
      onTaken?.();
    },
    [onTaken],
  );
  const release = useCallback(() => choose(null), [choose]);

  const lit = pointed ?? pressed;
  const light = useMemo<Light | null>(() => {
    if (lit === null) return null;
    const cells =
      picked?.userId === lit
        ? picked.cells
        : new Set(
            [...(owners ?? [])].flatMap(([cell, userId]) =>
              userId === lit ? [cell] : [],
            ),
          );
    return cells.size === 0
      ? null
      : { userId: lit, color: colorOf(lit), cells };
  }, [lit, picked, owners, colorOf]);

  const view = useMemo(
    () =>
      people.length === 0
        ? null
        : {
            ...told,
            tonight,
            open,
            pressed,
            toggle,
            press: (userId: string) =>
              choose(userId === pressed ? null : userId),
            point: setPointed,
          },
    [people, told, tonight, open, pressed, toggle, choose],
  );
  const lighting = useMemo(
    () => ({ light, chair, release }),
    [light, chair, release],
  );
  return { view, lighting };
}
