// What a crew nobody named is called (PROTOCOL.md section 12d, "Names"), pinned by
// vectors/crews/names.json. Names out, never a sentence: each app joins them by its own list rules and
// has its own words for "Someone", "2 more" and a crew of one.
import { wholeName } from "../display-name";

/** The most names a title says before it counts the rest. */
const TITLE_NAMES = 5;

export interface NamedPerson {
  readonly userId: string;
  readonly name: string | null;
}

/** A name somebody gave, or the names to say, with how many more there are. Null is "Someone". */
export type CrewTitle =
  | { readonly name: string }
  | { readonly names: readonly (string | null)[]; readonly more: number };

/**
 * A crew's title for one reader: its other people, so nobody reads their own name and everybody reads
 * whoever made it. `you` is null for someone looking in from the link.
 */
export function crewTitle(
  crew: {
    readonly name: string | null;
    readonly people: readonly NamedPerson[];
  },
  you: string | null,
): CrewTitle {
  if (crew.name !== null) return { name: crew.name };
  const others = crew.people.filter((person) => person.userId !== you);
  const said =
    others.length > TITLE_NAMES ? others.slice(0, TITLE_NAMES - 1) : others;
  return {
    names: said.map((person) => wholeName(person.name)),
    more: others.length - said.length,
  };
}
