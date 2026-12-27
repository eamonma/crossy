// Who was there, said round the disc (vectors/long-player/names.json): whole where they go in, by their
// initials where they do not, and the same for everyone. Pure.
import { deal } from "./deal";
import { fitWords, measuredOn, widthOf } from "./letters";
import type { OwnWidth, Round } from "./letters";
import { NUMBERS } from "./numbers";

const N = NUMBERS.names;

export interface Somebody<Name = string> {
  readonly name: Name;
  /** The colour they wore, or null when nothing says. */
  readonly slot: number | null;
}
export interface There {
  /** Who placed a square, in the order of their first. Null for one who is not in the crew. */
  readonly people: readonly Somebody<string | null>[];
  /** The crew's people who were there and placed none. */
  readonly there: readonly Somebody[];
  /** How many who were there are not in the crew. */
  readonly others: number;
  /** "3 others", as the reader's language has it, for so many as `othersOf` says. */
  readonly othersSaid: string;
}
export interface Said extends Round {
  readonly words: string;
  /** 0 is the outer one. */
  readonly ring: number;
  /** A drop of each colour, where its middle is, in degrees. */
  readonly drops: readonly {
    readonly slot: number | null;
    readonly at: number;
  }[];
}
interface Entry {
  readonly words: string;
  readonly slots: readonly (number | null)[];
  /** It counts people and names none. */
  readonly counts?: boolean;
}

/** How many are counted and not named. */
export const othersOf = ({
  people,
  others,
}: Pick<There, "people" | "others">): number =>
  Math.max(others, people.filter(({ name }) => name === null).length);

function entriesOf({ people, there, others, othersSaid }: There): Entry[] {
  const entries: Entry[] = [];
  const nameless: (number | null)[] = [];
  for (const { name, slot } of [...people, ...there])
    if (name === null) nameless.push(slot);
    else entries.push({ words: name, slots: [slot] });
  if (othersOf({ people, others }) > 0)
    entries.push({
      words: othersSaid,
      slots: nameless.length > 0 ? nameless.slice(0, N.drop.most) : [null],
      counts: true,
    });
  return entries;
}

/** "Maya C.", where that is shorter than what there was. */
export function initialled(name: string): string {
  const words = name.split(" ");
  const last = words.pop()!;
  if (words.length === 0) return name;
  const short = `${words.join(" ")} ${[...last][0] ?? ""}.`;
  return short.length < name.length ? short : name;
}

/** The arcs in the order they are read. */
const ARCS = {
  1: [
    [0, false],
    [0, true],
  ],
  2: [
    [0, false],
    [1, false],
    [1, true],
    [0, true],
  ],
} as const;

export function ringsOf(
  all: There,
  half: number,
  own: OwnWidth,
): { readonly rings: 1 | 2; readonly said: readonly Said[] } {
  const { high, drop, between } = N;
  const line = (ring: number): number => half - N.edge - ring * N.lines;
  const dropsWide = ({ slots }: Entry): number =>
    slots.length * 2 * drop.r + (slots.length - 1 + 1.6) * drop.apart;
  const wide = (entry: Entry): number =>
    dropsWide(entry) + widthOf(entry.words, high, own);

  const dealt = (entries: readonly Entry[], rings: 1 | 2) => {
    const widths = entries.map(wide);
    const { full, places } = deal(
      entries.length,
      ARCS[rings].map(
        ([ring]) => ((line(ring) + high * N.middle) * N.arc * Math.PI) / 180,
      ),
      (from, to) =>
        widths.slice(from, to).reduce((sum, w) => sum + w, 0) +
        Math.max(0, to - from - 1) * between,
      0,
    )!;
    return full > 1 ? null : { rings, entries, widths, places };
  };
  const short = (entries: readonly Entry[], say: (w: string) => string) =>
    entries.map((e) => (e.counts === true ? e : { ...e, words: say(e.words) }));

  const whole = entriesOf(all);
  const initials = short(whole, initialled);
  let set =
    dealt(whole, 1) ??
    dealt(whole, 2) ??
    dealt(initials, 1) ??
    dealt(initials, 2);
  let most = Math.max(
    ...initials.map(({ words }) => widthOf(words, high, own)),
  );
  while (set === null) {
    most -= N.narrower;
    set = dealt(
      short(initials, (words) => fitWords(words, high, most, own)),
      2,
    );
  }

  const { rings, entries, widths, places } = set;
  const said = places.flatMap(([from, to], arc): Said[] => {
    const [ring, foot] = ARCS[rings][arc]!;
    const r = line(ring) + (foot ? high : 0);
    const on = measuredOn({ r, foot, at: 0 }, high);
    const at = (along: number): number =>
      foot ? 90 - degrees(along / on) : -90 + degrees(along / on);
    let x =
      -(
        widths.slice(from, to).reduce((sum, w) => sum + w, 0) +
        (to - from - 1) * between
      ) / 2;
    return entries.slice(from, to).map((entry, i): Said => {
      const width = widths[from + i]!;
      const start = x;
      x += width + between;
      const words = start + dropsWide(entry);
      return {
        words: entry.words,
        ring,
        foot,
        r,
        at: at((words + start + width) / 2),
        drops: entry.slots.map((slot, k) => ({
          slot,
          at: at(start + drop.r + k * (2 * drop.r + drop.apart)),
        })),
      };
    });
  });
  return { rings, said };
}
const degrees = (radians: number): number => (radians * 180) / Math.PI;
