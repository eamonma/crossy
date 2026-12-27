// What stands on the label (vectors/long-player/label.json): the title over the hole, and under it the day and how
// long it took. Pure.
import { deal } from "./deal";
import { fitWords, widthOf } from "./letters";
import type { OwnWidth } from "./letters";
import { NUMBERS } from "./numbers";

const { edge, title: T, facts: F } = NUMBERS.label;

export interface LabelLine {
  readonly words: string;
  readonly high: number;
  /** Where its letters stand, down from the middle. */
  readonly y: number;
}
interface Block {
  readonly high: number;
  readonly lines: readonly string[];
}

export function labelOf(
  {
    title,
    facts,
    r,
  }: {
    readonly title: string;
    /** The day, and the time where that is known. */
    readonly facts: readonly string[];
    readonly r: number;
  },
  own: OwnWidth,
): readonly LabelLine[] {
  const wide = (words: string, high: number): number =>
    widthOf(words, high, own);
  /** How wide the label is for letters that stand here. */
  const room = (y: number, high: number): number => {
    const far = Math.max(Math.abs(y), Math.abs(y - high));
    return 2 * Math.sqrt(Math.max(1e-12, (r - edge) ** 2 - far ** 2));
  };
  const over = (line: number, of: number, high: number): number =>
    -T.from - (of - 1 - line) * high * T.lines;
  const under = (line: number, high: number): number =>
    F.from + high + line * high * F.lines;

  const words = title.split(" ");
  const roomsOver = (of: number, high: number): number[] =>
    Array.from({ length: of }, (_, i) => room(over(i, of, high), high));
  const whole = (): Block | null => {
    for (const [i, [largest, smallest]] of T.sizes.entries())
      for (let high = largest!; high >= smallest!; high -= 1) {
        const dealt = deal(
          words.length,
          roomsOver(i + 1, high),
          (from, to) => wide(words.slice(from, to).join(" "), high),
          1,
        );
        if (dealt === null || dealt.full > 1) continue;
        const lines = dealt.places.map(([from, to]) =>
          words.slice(from, to).join(" "),
        );
        return { high, lines };
      }
    return null;
  };
  const shortened = (): Block => {
    const high = T.sizes.at(-1)![1]!;
    const left = [...words];
    const lines: string[] = [];
    const rooms = roomsOver(3, high);
    for (const [i, has] of rooms.entries()) {
      const line: string[] = [];
      while (
        left.length > 0 &&
        wide([...line, left[0]!].join(" "), high) <= has
      )
        line.push(left.shift()!);
      const ends = left.length > 0 && (i === 2 || line.length === 0);
      lines.push(
        ends
          ? fitWords([...line, ...left].join(" "), high, has, own)
          : line.join(" "),
      );
      if (ends || left.length === 0) break;
    }
    return { high, lines };
  };
  const name = whole() ?? shortened();
  const below = factsUnder(
    facts,
    (line, high) => room(under(line, high), high),
    own,
  );
  return [
    ...name.lines.map((line, i) => ({
      words: line,
      high: name.high,
      y: over(i, name.lines.length, name.high),
    })),
    ...below.lines.map((line, i) => ({
      words: line,
      high: below.high,
      y: under(i, below.high),
    })),
  ];
}

function factsUnder(
  facts: readonly string[],
  room: (line: number, high: number) => number,
  own: OwnWidth,
): Block {
  const [largest, smallest] = F.sizes as [number, number];
  for (let high = largest; high >= smallest; high -= 1)
    if (facts.every((fact, i) => widthOf(fact, high, own) <= room(i, high)))
      return { high, lines: facts };
  for (let high = F.wrapped; high >= smallest; high -= 1) {
    const lines = broken(facts, high, room, own);
    if (lines !== null) return { high, lines };
  }
  return {
    high: smallest,
    lines: facts.map((fact, i) =>
      fitWords(fact, smallest, room(i, smallest), own),
    ),
  };
}
/** Each fact from a line of its own, on to the next where that is full. Null where a word goes in none. */
function broken(
  facts: readonly string[],
  high: number,
  room: (line: number, high: number) => number,
  own: OwnWidth,
): readonly string[] | null {
  const lines: string[] = [];
  const fits = (words: string): boolean =>
    widthOf(words, high, own) <= room(lines.length, high);
  for (const fact of facts) {
    let line = "";
    for (const word of fact.split(" ")) {
      const next = `${line} ${word}`.trim();
      if (fits(next)) {
        line = next;
        continue;
      }
      if (line === "") return null;
      lines.push(line);
      if (!fits(word)) return null;
      line = word;
    }
    lines.push(line);
  }
  return lines;
}
