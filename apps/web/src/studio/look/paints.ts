// The colors to paint squares with by hand: the look's own, then a few that go with any.
import { Looks } from "@crossy/studio";
import type { Look } from "@crossy/protocol/studio";
import { lookName, words } from "./words";

export interface Paint {
  readonly color: string;
  readonly name: string;
}
const { paint } = words;
const ANY: readonly Paint[] = (
  Object.keys(Looks.PAINTS) as readonly Looks.PaintName[]
).map((name) => ({ color: Looks.PAINTS[name], name: paint[name] }));
export const FIRST_PAINT: string = Looks.PAINTS.peach;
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
