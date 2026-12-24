// One line of poster type, as wide as what it is in.
import { useMemo } from "react";

import "./metal.css";

export type MetalKind = "gold" | "chrome";
const FACE: Readonly<Record<MetalKind, string>> = {
  gold: '"Bowlby One", Impact, sans-serif',
  chrome: "Anton, Impact, sans-serif",
};
export const FONTS = {
  gold: '40px "Bowlby One"',
  chrome: "40px Anton",
  panel: '800 40px "Saira Extra Condensed"',
} as const;

const widths = new Map<string, number>();
let pen: CanvasRenderingContext2D | null = null;
/** How wide a line is in capitals, which the stylesheet makes of it, in its own size. A look is not shown before its faces are here, so what is measured
 * is what is drawn. */
function ems(text: string, metal: MetalKind): number {
  const key = `${metal} ${text}`;
  const known = widths.get(key);
  if (known !== undefined) return known;
  pen ??= document.createElement("canvas").getContext("2d");
  let wide = [...text].length * 0.7;
  if (pen !== null) {
    pen.font = `100px ${FACE[metal]}`;
    wide = pen.measureText(text.toUpperCase()).width / 100;
  }
  widths.set(key, wide);
  return wide;
}

/** What the two faces have letters for. Other alphabets and emoji are not cast in metal: they would come
 * out as blanks. */
const CAST = /^[\x20-\x7e\xa0-\xff‘-”…]*$/;
export const canCast = (text: string): boolean => CAST.test(text);

export function Metal({
  text,
  metal = "gold",
  most = 30,
  share = 94,
  tall = 100,
}: {
  text: string;
  metal?: MetalKind;
  /** The largest it gets, as a share of the width it is in. */
  most?: number;
  /** How much of the width it may fill. */
  share?: number;
  /** The largest it gets, as a share of the height. */
  tall?: number;
}) {
  const size = useMemo(
    () => Math.min(most, share / (ems(text, metal) + 0.12)),
    [text, metal, most, share],
  );
  return (
    <span
      className="art-metal"
      data-metal={metal}
      style={{ fontSize: `min(${size.toFixed(3)}cqw, ${tall.toFixed(2)}cqh)` }}
    >
      <i>{text}</i>
      <b>{text}</b>
    </span>
  );
}
