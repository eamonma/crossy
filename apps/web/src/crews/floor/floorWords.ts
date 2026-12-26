// How a solved puzzle is said where it lies: when, in how long, and who was there. INV-6: a name, a size
// and a count of squares, and never a letter.
import type { CrewPerson, CrewTile } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { joinList } from "../../ui/listJoin";
import { calledAtTable, puzzleName, sayTime } from "../words";
import type { Pressed } from "./look";

const C = Copy.crews.laid;

/** "22 December 2026", in the reader's own order. */
export const sayDay = (iso: string): string => DAY.format(new Date(iso));
const DAY = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** Who was there, by name for the crew's people and counted for the rest. */
function whoIn(
  tile: CrewTile,
  people: readonly CrewPerson[],
  you: string,
): string[] {
  const called = calledAtTable(people);
  const by = people.filter((person) => tile.by.includes(person.userId));
  return [
    ...by.map(({ userId }) =>
      userId === you ? Copy.crews.you : called.get(userId)!,
    ),
    ...(tile.others > 0
      ? [Copy.crews.page.together.others({ count: tile.others })]
      : []),
  ];
}
export const sayWho = (...asked: Parameters<typeof whoIn>): string =>
  joinList(whoIn(...asked));

export function sayWhen(tile: CrewTile): string {
  const date = sayDay(tile.completedAt);
  return tile.seconds === null
    ? date
    : C.solvedOn({ date, time: sayTime(tile.seconds) });
}

export const sayPlaced = (tile: CrewTile, placed: number): string =>
  C.squares({ placed, count: tile.order.length });

/** Everything about it in one breath, for whoever hears it. */
export const sayAll = (
  tile: CrewTile,
  people: readonly CrewPerson[],
  you: string,
): string =>
  [puzzleName(tile), sayWhen(tile), sayWho(tile, people, you)]
    .filter((part) => part !== "")
    .join(". ");

/** The most names pressed into an underside before the rest are counted. */
const NAMES = 6;

export function sayUnderside(
  tile: CrewTile,
  people: readonly CrewPerson[],
  you: string,
): Pressed {
  const names = whoIn(tile, people, you);
  const squares = [...tile.mask.join("")].filter((c) => c === ".").length;
  return {
    date: sayDay(tile.completedAt),
    names:
      names.length > NAMES
        ? [
            ...names.slice(0, NAMES - 1),
            Copy.crews.more({ count: names.length - NAMES + 1 }),
          ]
        : names,
    foot: C.all({ count: squares }),
  };
}
