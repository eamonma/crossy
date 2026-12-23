// What a crew nobody named is called, and a person's first name (PROTOCOL.md section 12d, "Names"),
// pinned by vectors/crews/names.json. Names out, never a sentence: each app joins them by its own list
// rules and has its own words for "Someone", "2 more" and a crew of one.
import { COLLAPSIBLE_WHITESPACE } from "../display-name";

const SPACES = new RegExp(`[${COLLAPSIBLE_WHITESPACE}]+`);

/** The most names a title says before it counts the rest. */
const TITLE_NAMES = 5;

/** A display name's words. A name from a sign-in provider may not have been tidied. */
function wordsOf(name: string | null): string[] {
  return (name ?? "").split(SPACES).filter((word) => word !== "");
}

/**
 * A display name up to its first space, or null for no name. The one form of a name shown to someone
 * who is signed out.
 */
export function firstName(name: string | null): string | null {
  return wordsOf(name)[0] ?? null;
}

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
  const firsts = said.map((person) => firstName(person.name));
  return {
    names: said.map((person, i) => {
      const first = firsts[i]!;
      const shared = firsts.filter((other) => other === first).length > 1;
      return first !== null && shared ? wordsOf(person.name).join(" ") : first;
    }),
    more: others.length - said.length,
  };
}
