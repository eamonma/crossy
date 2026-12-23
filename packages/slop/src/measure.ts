// How hard a clue is, as a small model finds it: from the clue and the length alone, then with half the
// letters in (design/slop/ARCHITECTURE.md section 7).
import type { Got } from "@crossy/protocol";
import { lettersIn } from "./board";
import { numberOf } from "./random";
import type { Reply } from "./reply";

export interface Measured {
  /** The choice's key: "12A.0". */
  readonly key: string;
  readonly letters: string;
  readonly text: string;
}

/** Every other letter, with _ for the rest. One answer always shows the same half. */
export function half(letters: string): string {
  const odd = numberOf(letters) % 2;
  return [...letters].map((c, i) => (i % 2 === odd ? c : "_")).join("");
}

const [idOf, rankOf] = [0, 1].map(
  (part) => (key: string) => key.split(".")[part]!,
) as [(key: string) => string, (key: string) => string];

/**
 * The clues in batches of at most `size`, mixed, so no batch is one corner of a board. All the first
 * choices come before any second, which keeps two clues for one answer apart.
 */
export function batches(
  items: readonly Measured[],
  size: number,
): Measured[][] {
  const mixed = [...items].sort(
    (a, b) =>
      Number(rankOf(a.key)) - Number(rankOf(b.key)) ||
      numberOf(idOf(a.key)) - numberOf(idOf(b.key)) ||
      (a.key < b.key ? -1 : 1),
  );
  const count = Math.ceil(items.length / size);
  return Array.from({ length: count }, (_, n) =>
    mixed.filter((_, i) => i % count === n),
  );
}

export const coldLines = (batch: readonly Measured[]): string =>
  batch.map((x, i) => `${i + 1}. ${x.text} (${x.letters.length})`).join("\n");
export const halfLines = (batch: readonly Measured[]): string =>
  batch.map((x, i) => `${i + 1}. ${x.text} (${half(x.letters)})`).join("\n");

/** What was answered to each clue. Null when most of the batch is missing, which measures nothing. */
export function readAnswers(
  reply: Reply | null,
  batch: readonly Measured[],
): Record<string, string> | null {
  if (reply === null) return null;
  const said = batch.map((x, i) => [x.key, reply[String(i + 1)]] as const);
  const missing = said.filter(([, answer]) => answer === undefined).length;
  if (missing * 2 > batch.length) return null;
  return Object.fromEntries(
    said.map(([key, answer]) => [key, lettersIn(answer)]),
  );
}

/** Null for a clue the solver was never given, or would not read. */
export function gotOf(
  { key, letters }: Measured,
  cold: Readonly<Record<string, string>>,
  helped: Readonly<Record<string, string>>,
): Got | null {
  if (cold[key] === letters) return "once";
  if (cold[key] === undefined || helped[key] === undefined) return null;
  return helped[key] === letters ? "letters" : "hard";
}
