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

const camel = (kind: string): string =>
  kind.replace(/-[a-z]/g, (part) => part[1]!.toUpperCase());

/** A title's name, "The closer", or null for one this build has never heard of. */
export function sayTitle(kind: string): string | null {
  const names: Readonly<
    Record<string, { readonly name?: unknown } | undefined>
  > = Copy.endgame.title;
  const name = names[camel(kind)]?.name;
  return typeof name === "string" ? name : null;
}

/** Whom a puzzle's rarest title is for: the crew's people by name, and everyone there for the room's own. */
export function sayEarned(
  tile: CrewTile,
  people: readonly CrewPerson[],
  you: string,
): string {
  const by = tile.lead?.by ?? [];
  if (by.length === 0) return sayWho(tile, people, you);
  const ids = by.map((i) => tile.people[i]!.userId);
  const named = ids.filter((id): id is string => id !== null);
  return sayWho(
    { ...tile, by: named, others: ids.length - named.length },
    people,
    you,
  );
}

export const sayPuzzle = (tile: CrewTile): string =>
  C.earned({ title: puzzleName(tile), date: sayDay(tile.completedAt) });

/** How the floor is while the table is turned back: when, how many, and the newest then. */
export function sayNight(
  shown: number,
  all: number,
  tile: CrewTile | null,
): readonly [string, string, string] {
  if (shown === 0) return [C.before, C.shown({ count: 0 }), ""];
  const count = C.shown({ count: shown });
  return shown >= all || tile === null
    ? [C.today, count, ""]
    : [sayDay(tile.completedAt), count, C.newest({ title: puzzleName(tile) })];
}

/** Everything about it in one breath, for whoever hears it. */
export const sayAll = (
  tile: CrewTile,
  people: readonly CrewPerson[],
  you: string,
): string =>
  [
    puzzleName(tile),
    sayWhen(tile),
    sayWho(tile, people, you),
    tile.lead === null ? "" : (sayTitle(tile.lead.kind) ?? ""),
  ]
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
