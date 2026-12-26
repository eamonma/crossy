// What everyone was like, as a finished room's page holds it (design/post-game/PERSONALITIES.md):
// the reader's own and everyone else's, whether everyone's is open, and whose squares the board lights.
// Endgame.tsx keeps the one state; the panel (Personalities.tsx) sets it and the boards read it.
//
// The light is one person's at a time: whoever was pressed, else whoever the mouse is on. Just after
// the ceremony it is the reader's own. It lasts only while the room rests on its finished board: a
// person who plays, steps or opens a word comes back to the board as it rests (`release`).
import {
  createContext,
  useCallback,
  useContext,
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

export interface PersonalitiesView extends Told {
  readonly tonight: boolean;
  readonly open: boolean;
  /** Whoever was pressed, or null: the board as it rests. */
  readonly pressed: string | null;
  readonly light: Light | null;
  readonly toggle: () => void;
  readonly press: (userId: string) => void;
  readonly point: (userId: string | null) => void;
  readonly release: () => void;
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
}: {
  people: readonly SaidPersonality[];
  self: string | null;
  /** Who placed each square, or null while it is not known: then nobody's can be lit. */
  owners: ReadonlyMap<number, string> | null;
  colorOf: (userId: string) => string;
  tonight: boolean;
  /** This page saw the finish land, so its reader's own squares are lit once the ceremony is over. */
  live: boolean;
}): PersonalitiesView | null {
  const told = useMemo(() => tell(people, self), [people, self]);
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const [pointed, setPointed] = useState<string | null>(null);
  const pressed =
    chosen === undefined
      ? live && told.mine !== null
        ? told.mine.userId
        : null
      : chosen;

  const toggle = useCallback(() => {
    setOpen((o) => !o);
    setPointed(null);
  }, []);
  const press = useCallback((userId: string) => {
    setChosen(userId);
    setPointed(null);
  }, []);
  const release = useCallback(() => {
    setChosen(null);
    setPointed(null);
  }, []);

  const lit = pointed ?? pressed;
  const light = useMemo<Light | null>(() => {
    if (lit === null || owners === null) return null;
    const cells = new Set<number>();
    for (const [cell, userId] of owners) if (userId === lit) cells.add(cell);
    return cells.size === 0
      ? null
      : { userId: lit, color: colorOf(lit), cells };
  }, [lit, owners, colorOf]);

  return useMemo(
    () =>
      people.length === 0
        ? null
        : {
            ...told,
            tonight,
            open,
            pressed,
            light,
            toggle,
            press: (userId) => (userId === pressed ? release() : press(userId)),
            point: setPointed,
            release,
          },
    [people, told, tonight, open, pressed, light, toggle, press, release],
  );
}
