// The words a link has under its picture: what everyone was like, in the order they came to the puzzle, and nobody by
// name, so nobody is left out. "A metronome and a headliner solved this on Crossy."
import { Copy } from "@crossy/copy/server";

const { kinds: K, page } = Copy.share;
const KINDS: Readonly<
  Record<string, (args: { count: number; amount: string }) => string>
> = {
  "homebody.name": K.homebody,
  "steadyHand.name": K.steadyHand,
  "metronome.name": K.metronome,
  "scribbler.name": K.scribbler,
  "lateBloomer.name": K.lateBloomer,
  "earlyBird.name": K.earlyBird,
  "workhorse.name": K.workhorse,
  "openingAct.name": K.openingAct,
  "meddler.name": K.meddler,
  "wanderer.name": K.wanderer,
  "topBilling.name": K.topBilling,
  "allRounder.name": K.allRounder,
  "regular.name": K.regular,
  "cameo.name": K.cameo,
};
/** A chat shows about two lines. */
const LONGEST = 100;

const amountOf = (n: number): string =>
  n < 10 ? K.numeral({ digit: `d${n}` }) : String(n);
/** Its first letter a capital. ASCII, as every word of the catalog's here begins (INV-1). */
const begun = (words: string): string =>
  words.replace(/^[a-z]/, (c) => c.toUpperCase());

function joined(items: readonly string[]): string {
  const { two, series, last } = Copy.common.list;
  if (items.length < 2) return items[0] ?? "";
  if (items.length === 2) return two({ first: items[0]!, second: items[1]! });
  const rest = items
    .slice(0, -1)
    .reduceRight((after, first) => series({ first, rest: after }));
  return last({ rest, last: items.at(-1)! });
}

/** `kinds` is what each person who placed a square was like, a key as the room keeps it, or null where nothing says. */
export function sayWho(kinds: readonly (string | null)[]): string {
  if (kinds.length === 1) return page.description({ company: "solo" });
  const counts = new Map<string, number>();
  for (const kind of kinds) {
    if (kind === null || !Object.hasOwn(KINDS, kind))
      return page.description({ company: "together" });
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  if (counts.size === 0) return page.description({ company: "together" });
  const people = begun(
    joined(
      [...counts].map(([kind, count]) =>
        KINDS[kind]!({ count, amount: amountOf(count) }),
      ),
    ),
  );
  const whole = K.solved({ people });
  return whole.length <= LONGEST
    ? whole
    : K.many({ amount: begun(amountOf(kinds.length)) });
}
