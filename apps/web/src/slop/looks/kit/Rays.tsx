// Rays from one point, as shapes. No two are quite as wide as each other: in even ones every edge runs
// straight on through the middle, and on a wide screen the upright pair read as a seam down the page.
import { memo } from "react";

const FAR = 160;
const WIDTHS = [1, 0.72, 1.24, 0.88, 1.16];
/** Each ray goes a little under the next, so nothing shows between two. */
const UNDER = 0.4;
const at = (degrees: number): string => {
  const a = (degrees * Math.PI) / 180;
  return `${(FAR * Math.sin(a)).toFixed(2)} ${(-FAR * Math.cos(a)).toFixed(2)}`;
};

export const Rays = memo(function Rays({
  count,
  tones,
}: {
  /** How many there are, a whole number of times `tones`. */
  count: number;
  /** How many colours take turns. */
  tones: number;
}) {
  const paths = Array.from({ length: tones }, () => "");
  const wide = (i: number): number => WIDTHS[i % WIDTHS.length]!;
  let all = 0;
  for (let i = 0; i < count; i += 1) all += wide(i);
  let from = 0;
  for (let i = 0; i < count; i += 1) {
    const to = from + (wide(i) / all) * 360;
    paths[i % tones] += `M0 0L${at(from)}L${at(to + UNDER)}z`;
    from = to;
  }
  return (
    <svg
      className="art-rays"
      viewBox="-100 -100 200 200"
      preserveAspectRatio="xMidYMid slice"
    >
      {paths.map((d, tone) => (
        <path key={tone} data-tone={tone} d={d} />
      ))}
    </svg>
  );
});
