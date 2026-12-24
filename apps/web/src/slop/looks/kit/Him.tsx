// The mascot in a costume. He is still flat, still blue and still the app's own drawing: the costume is a
// second drawing over him that takes the same pose and moves by the same rules (slop.css).
import type { ReactNode } from "react";
import { Mascot } from "../../Mascot";
import { POSES } from "../../poses";
import type { HimShown } from "../look";
import "./him.css";

/** One for each poster. */
const HATS: readonly ReactNode[] = [
  // A judge's wig
  <g key="wig">
    <path
      className="pale"
      d="M-31 24c-9-2-9-14-2-17-7-4-6-16 1-18-4-9 4-18 12-17 3-9 15-12 21-6 8-5 18 0 20 8 9-1 15 9 11 17 7 3 7 14 0 18 7 4 5 15-3 16-6 1-9-4-8-9 2-12 1-22-4-28-14-7-30-6-40 1-4 8-4 18-2 27 1 5-1 9-6 8z"
    />
    <path
      className="line"
      d="M-20-22q5 5 10 0q5 5 10 0q5 5 10 0q5 5 10 0M-31-8q5 4 8 0M-32 8q5 4 9 0M24-8q4 4 8 0M25 8q4 4 9 0"
    />
  </g>,
  // A space helmet
  <g key="helmet">
    <circle r="42" className="glass" />
    <path d="M-34 25q34 18 68 0l3 9q-37 18-74 0z" className="gold" />
    <path className="shine" d="M-30-14q8-18 26-22" />
    <circle cx="-41" cy="4" r="6" className="gold" />
    <circle cx="41" cy="4" r="6" className="gold" />
  </g>,
  // A velvet beret and its plume
  <g key="beret">
    <path
      className="pale"
      d="M12-32c4-22 24-30 40-22-8 0-10 4-8 8-6-2-9 2-8 6-6-1-9 3-9 7z"
    />
    <path
      className="velvet"
      d="M-32-24c-8-14 8-30 32-29 24 0 38 10 33 24-2 7-9 9-14 7-16-6-32-6-51-2z"
    />
    <path className="gold" d="M-31-26q30-9 58-1l-1 6q-29-7-56 1z" />
    <circle cx="-14" cy="-32" r="5" className="gold" />
  </g>,
];

export function Him({ deal, pose, flip, still }: HimShown) {
  const [x, y, turn] = POSES[pose].body;
  const hat = deal % HATS.length;
  return (
    <span className="art-him" data-flip={flip || undefined}>
      <Mascot pose={pose} still={still} />
      {/* Nobody is dressed up when a puzzle did not work. */}
      {pose !== "stuck" && (
        <span
          className="slop-mascot art-costume"
          data-pose={pose}
          data-still={still || undefined}
        >
          <svg viewBox="0 0 120 160">
            <g transform={`translate(${x} ${y}) rotate(${turn})`}>
              <g data-part="body">
                <g className="chain">
                  <path d="M-23 12q23 30 46 0" />
                  <circle cx="0" cy="29" r="8" />
                </g>
                {HATS[hat]}
              </g>
            </g>
          </svg>
        </span>
      )}
    </span>
  );
}
