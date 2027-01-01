// The colors to paint squares with by hand: the look's own, then a few that go with any.
import { Looks } from "@crossy/studio";
import type { Look } from "@crossy/protocol/studio";
import { lookName, words } from "./words";

export interface Paint {
  readonly color: string;
  readonly name: string;
}
const { paint } = words;
/** What a maker paints a puzzle's squares with. It is kept in the puzzle, and is no token of the page. */
const ANY: readonly Paint[] = [
  { color: "#ffc9a3", name: paint.peach },
  { color: "#f7c65b", name: paint.gold },
  { color: "#f08a3c", name: paint.orange },
  { color: "#e8604c", name: paint.coral },
  { color: "#f6afc0", name: paint.pink },
  { color: "#7cc5cc", name: paint.blue },
  { color: "#8cbf4a", name: paint.green },
  { color: "#fff3df", name: paint.cream },
  { color: "#1d1b18", name: paint.ink },
];
export const FIRST_PAINT = ANY[0]!.color;
/** Two rows of them, with the picker and the eraser. */
const MOST = 14;

export function paintsFor(look: Look, k: number): readonly Paint[] {
  const { wears } = look;
  const flat = Looks.flatOf(look, k);
  const came = look.things.find((thing) => thing.look);
  const named =
    came === undefined
      ? null
      : Looks.readOf<string | null>(flat, came.id, "colors");
  const own =
    came === undefined
      ? []
      : ((typeof named === "string"
          ? Looks.colorsNamed(came.drawn, named)
          : null
        )?.day ?? []);
  const all = [
    ...ANY,
    ...[...new Set(own)].map((color, i) => ({
      color,
      name: paint.own({ look: lookName(wears ?? ""), number: i + 1 }),
    })),
  ];
  return all
    .filter(({ color }, i) => all.findIndex((one) => one.color === color) === i)
    .slice(0, MOST);
}
export const paintName = (color: string): string =>
  ANY.find((one) => one.color === color)?.name ?? color;
