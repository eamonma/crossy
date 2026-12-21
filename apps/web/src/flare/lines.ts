// What the flare says (design/solve/FLARE.md F5, F11, F12, F14, F15, F18), every word from the copy
// catalog: room.flare, solve.clueTag and solve.clueName, names joined with common.list.
import { Copy } from "@crossy/copy/web";
import type { Clue } from "../domain/types";
import { joinList } from "../ui/listJoin";
import type { FlareShown } from "./model";

type Word = Pick<Clue, "number" | "direction">;

/** The callers' names in call order, a stranger as room.unnamedPerson (F15). */
export function callerNames(shown: FlareShown): string[] {
  return shown.callers.map((c) => c.name ?? Copy.room.unnamedPerson);
}

/** "Mara is here", "Mara and Jun are here" (F11, F14). */
export function hereLine(shown: FlareShown): string {
  return Copy.room.flare.here({
    names: joinList(callerNames(shown)),
    count: shown.callers.length,
  });
}

/** The clue's short label, "12A" (F11). */
export function wordTag(word: Word): string {
  return Copy.solve.clueTag({
    number: word.number,
    direction: word.direction,
  });
}

/** The clue's spoken name, "12 Across". */
export function wordName(word: Word): string {
  return Copy.solve.clueName({
    number: word.number,
    direction: word.direction,
  });
}

/** What a screen reader hears, quietly (F18). */
export function announceLine(shown: FlareShown): string {
  return Copy.room.flare.announce({
    names: joinList(callerNames(shown)),
    count: shown.callers.length,
    label: wordName(shown.clue),
    clue: shown.clue.text ?? "",
  });
}

/** The sender's one quiet line (F5). */
export function sentLine(word: Word): string {
  return Copy.room.flare.sent({ label: wordName(word) });
}
