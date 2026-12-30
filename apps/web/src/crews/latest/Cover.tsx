// A solved puzzle as a small glazed slab, as it lies on the floor: its colours run together the same way
// (floor/bake.ts), with the black squares sharp over them. White clay until the colours come. INV-6: colours and a
// pattern, and never a letter.
import { memo, useEffect, useMemo, useRef } from "react";
import type { CrewTile } from "@crossy/protocol";
import { FIELD, NO_SLOT, fieldOf } from "../floor/bake";
import type { Rgb } from "../floor/bake";
import { IDENTITY_ROSTER } from "../../ui/identityRoster";
import { useTheme } from "../../ui/useTheme";
import type { LatestPuzzle } from "./latest";

const hex = (h: string): Rgb => [
  parseInt(h.slice(1, 3), 16) / 255,
  parseInt(h.slice(3, 5), 16) / 255,
  parseInt(h.slice(5, 7), 16) / 255,
];
/** Each person's colour on this ground, and last that of somebody nobody remembers. */
const peopleOn = (dark: boolean): readonly Rgb[] => {
  const all = IDENTITY_ROSTER.map((slot) => hex(dark ? slot.dark : slot.light));
  all[NO_SLOT] = [0.6, 0.58, 0.54];
  return all;
};
/** The clay the colours lie on, and how much of them there is. */
const CLAY = {
  day: { clay: [250, 248, 243], much: 0.86 },
  night: { clay: [120, 126, 146], much: 0.9 },
} as const;

/** What is laid never changes its colours, so each is worked out once. */
const fields = new Map<string, ImageData>();
function fieldFor(tile: CrewTile, dark: boolean): ImageData {
  const key = `${tile.gameId} ${dark}`;
  const known = fields.get(key);
  if (known !== undefined) return known;
  const { clay, much } = dark ? CLAY.night : CLAY.day;
  const from = fieldOf(tile, peopleOn(dark));
  const image = new ImageData(FIELD, FIELD);
  for (let i = 0; i < from.length; i += 4) {
    const bare = 1 - (from[i + 3]! / 255) * much;
    for (let c = 0; c < 3; c += 1)
      image.data[i + c] = from[i + c]! * much + clay[c]! * bare;
    image.data[i + 3] = 255;
  }
  fields.set(key, image);
  return image;
}

/** Drawn as it comes near the screen, since the row holds more than anybody sees at once. */
function Colours({ tile }: { tile: CrewTile }) {
  const dark = useTheme().theme === "dark";
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!;
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting !== true) return;
        seen.disconnect();
        el.getContext("2d")?.putImageData(fieldFor(tile, dark), 0, 0);
      },
      { rootMargin: "200px" },
    );
    seen.observe(el);
    return () => seen.disconnect();
  }, [tile, dark]);
  return <canvas ref={canvas} width={FIELD} height={FIELD} />;
}

export const Cover = memo(function Cover({
  rows,
  cols,
  mask,
  tile,
}: LatestPuzzle) {
  const black = useMemo(
    () =>
      mask
        .flatMap((row, y) =>
          [...row].map((square, x) =>
            square === "#" ? `M${x} ${y}h1v1h-1z` : "",
          ),
        )
        .join(""),
    [mask],
  );
  const most = Math.max(rows, cols);
  return (
    <span
      className="crew-cover-slab"
      style={{
        width: `${(cols / most) * 100}%`,
        aspectRatio: `${cols} / ${rows}`,
      }}
      aria-hidden
    >
      {tile !== null && <Colours tile={tile} />}
      <svg viewBox={`0 0 ${cols} ${rows}`} preserveAspectRatio="none">
        <path d={black} />
      </svg>
    </span>
  );
});
