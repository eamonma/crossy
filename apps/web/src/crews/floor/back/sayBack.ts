// What the back of a puzzle says, in the reader's language: its name, when, how long, and who was there by their
// own names, since it is made to be shown to somebody else. INV-6: a name, a day and who placed what, and never a
// letter of the solution. Pure.
import type { CrewPerson, CrewTile } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { othersOf } from "@crossy/long-player";
import type { BackFacts } from "@crossy/long-player";
import { calledAtTable, puzzleName, sayTimeBriefly } from "../../words";

const DAY = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
});

export function sayBack(
  tile: CrewTile,
  crew: readonly CrewPerson[],
): BackFacts {
  const { rows, cols, mask, squares, order, others, seconds } = tile;
  const called = calledAtTable(crew);
  const name = (userId: string): string =>
    called.get(userId) ?? Copy.common.someone;
  const placed = new Set(squares);
  const people = tile.people.filter((_, i) => placed.has(i));
  const said = people.map(({ userId, slot }) => ({
    name: userId === null ? null : name(userId),
    slot,
  }));
  const already = new Set(people.map(({ userId }) => userId));
  return {
    ...{ rows, cols, mask, squares, order },
    number: Copy.crews.laid.number({ number: tile.number }),
    title: puzzleName(tile),
    facts: [
      DAY.format(new Date(tile.completedAt)),
      ...(seconds === null ? [] : [sayTimeBriefly(seconds)]),
    ],
    there: {
      people: said,
      there: crew
        .filter(
          ({ userId }) => tile.by.includes(userId) && !already.has(userId),
        )
        .map(({ userId, slot }) => ({ name: name(userId), slot })),
      others,
      othersSaid: Copy.crews.page.together.others({
        count: othersOf({ people: said, others }),
      }),
    },
    slots: tile.people.map(({ slot }) => slot),
  };
}
