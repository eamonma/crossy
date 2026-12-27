// What asking about a clue says (design/solve/ASKING.md), every word from the copy catalog.
import type { ClueAsk } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import type { Clue } from "../domain/types";
import { MISSING_CLUE } from "../ui/ClueText";
import { joinList } from "../ui/listJoin";
import type { Answer } from "./api";

type Word = Pick<Clue, "number" | "direction">;
const A = Copy.asking;

/** "36 Down". */
export const clueName = ({ number, direction }: Word): string =>
  Copy.solve.clueName({ number, direction });

export const askersNames = (asks: readonly ClueAsk[]): string =>
  joinList([
    ...new Set(asks.map((a) => a.by.name?.trim() || Copy.common.someone)),
  ]);

/** "Greg Olsen asked you about 36 Down". */
export const askedLine = (names: string, clue: Word): string =>
  A.asked({ names, label: clueName(clue) });

/** What a screen reader hears when somebody asks. */
export const askedSpoken = (names: string, clue: Clue): string =>
  A.askedClue({
    names,
    label: clueName(clue),
    clue: clue.text ?? MISSING_CLUE,
  });

/** The one line of somebody who asked, whatever came of it. `soon`: they asked the same person less than a
 * minute ago. */
export function askOutcomeLine(
  answer: Answer<true>,
  name: string,
  clue: Word,
  soon: boolean,
): string {
  const label = clueName(clue);
  if (answer.ok) return A.sent({ name, label });
  switch (answer.why) {
    case "RATE_LIMITED":
    case "busy":
      return soon ? A.failed.soon({ name }) : A.failed.often;
    case "CLUE_FILLED":
      return A.failed.filledIn({ label });
    case "CANNOT_ASK":
      return A.failed.person({ name });
    case "offline":
      return Copy.common.errors.network;
    default:
      return Copy.common.errors.unknown;
  }
}
