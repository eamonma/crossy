// Front row: Crosstopher's render made for the TV (docs/design/crosstopher/tv/). He stands on the
// screen's own night floor, square on, his eyes on the board; the board is his only light. Two
// stills, lossless so the ground they fade into is the TV's to the level: the lobby's in the
// board's cool light, and the finish's in its gold with his eyes closed in arcs, laid over it and
// cross-faded in as the bloom lands (beats.ts frontRowLight). Every edge fades into the TV's
// ground, so he stands in the room and not in a framed picture.
import finish400 from "./front-row/front-row-finish-400.webp";
import finish800 from "./front-row/front-row-finish-800.webp";
import lobby400 from "./front-row/front-row-lobby-400.webp";
import lobby800 from "./front-row/front-row-lobby-800.webp";

/** The column's slot is 25 TV units wide (tv.css `--u`): 400 px at 1080p, 800 at 4K. */
const SIZES = "calc(min(100vw / 120, 100dvh / 67.5) * 25)";
const LOBBY = `${lobby400} 400w, ${lobby800} 800w`;
const FINISH = `${finish400} 400w, ${finish800} 800w`;

export function FrontRow({
  light,
  enter,
}: {
  light: "cool" | "gold";
  /** Fade him in: the finish, where the flat mark stood a moment ago. */
  enter: boolean;
}) {
  return (
    <div className="tv-front-row" data-enter={enter || undefined} aria-hidden>
      <img srcSet={LOBBY} sizes={SIZES} src={lobby400} alt="" />
      <img
        srcSet={FINISH}
        sizes={SIZES}
        src={finish400}
        alt=""
        data-on={light === "gold" || undefined}
      />
    </div>
  );
}
