// Prototype, throwaway. Direction: Marquee. Axis: the room's head. The titles run as one line of
// credits above the board, under the room's bar, in the order they played: each the title's name
// in the display face with who beside it, and each a button that plays that title's moment again.
// The board stays untouched below, its glazed tiles and the animals' last tiles clear.
import { Copy } from "@crossy/copy/web";
import { PlayIcon } from "@radix-ui/react-icons";
import { useRestingTitles } from "../../endgame/titles/TitlesSection";
import { listOf, useProto } from "./shared";

export function Marquee() {
  const resting = useRestingTitles();
  const { titles, colorOf, members, play, playing } = useProto();
  if (!resting) return null;
  const all = members.map((m) => m.userId);
  return (
    <nav className="ta-marquee" aria-label={Copy.endgame.reveal.list.title}>
      <span className="ta-marquee-label eg-caps" aria-hidden>
        {Copy.endgame.reveal.list.title}
      </span>
      <ol className="ta-marquee-row">
        {resting.credits.map((c, i) => {
          const t = titles[i]!;
          const room = c.people.length === 0;
          return (
            <li key={i} className="ta-marquee-item">
              <button
                type="button"
                className="ta-mq"
                data-playing={playing === i ? "" : undefined}
                aria-label={`${c.name}${room ? "" : `, ${listOf(c.people.map((p) => p.name))}`}. ${c.line} Play this moment.`}
                title={c.line}
                onClick={() => play(i)}
              >
                <span className="ta-mq-name">{c.name}</span>
                <span className="ta-mq-who">
                  {(room ? all : t.userIds).map((id) => (
                    <i
                      key={id}
                      className="ta-mq-dot"
                      style={{ background: colorOf(id) }}
                    />
                  ))}
                  {!room && (
                    <span className="ta-mq-names">
                      {listOf(c.people.map((p) => p.name))}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <button
        type="button"
        className="ta-marquee-all"
        onClick={resting.play}
        aria-label={Copy.endgame.reveal.again}
      >
        <PlayIcon width={14} height={14} aria-hidden />
        <span className="ta-marquee-alltext">{Copy.endgame.reveal.again}</span>
      </button>
    </nav>
  );
}
