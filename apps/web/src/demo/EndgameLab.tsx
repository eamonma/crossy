// The endgame's review lab, behind `?demo=endgame`: the production surface (endgame/Endgame.tsx)
// on synthetic rooms, inside the same framed panel and under the same toolbar a real room
// wears, with no backend. It exists so every state can be looked at and measured without a
// finished game to hand. Query parameters pick the room and the state:
//
//   room=four | solo | sittings | seven | big     which synthetic room (endgameFixtures.ts)
//   as=member | late | nobody | loading           what the two routes answered: both, picks
//                                                 only (a later joiner), neither, not yet
//   title=<text>                                  the room's name, in place of the fixture's
//   time=<seconds>                                the toolbar's time, held there (a long clock)
//   prose=1                                       clue prose over a grid that has none
//                                                 (endgameProse.ts), for the clue list
//
// Light and dark follow the app's theme, and reduced motion follows the system's setting. The
// room's reactions are inert here: there is no session to send them to.
import { useMemo, useState } from "react";
import { Endgame } from "../endgame/Endgame";
import type { EndgameData } from "../endgame/wire";
import { DEFAULT_RESOLVED_REACTION_SET } from "../reactions/reactionSet";
import type { UseReactions } from "../reactions/useReactions";
import { formatDuration } from "../ui/gameTime";
import { GameToolbar } from "../ui/GameToolbar";
import { endgameFixture } from "./endgameFixtures";
import { withProse } from "./endgameProse";

const INERT_REACTIONS: UseReactions = {
  entries: [],
  hudOpen: false,
  hudCell: null,
  send: () => {},
  sendFromHud: () => {},
  closeHud: () => {},
  handleKeyDown: () => false,
  handleKeyUp: () => {},
};

export function EndgameLab({ params }: { params: URLSearchParams }) {
  const roomName = params.get("room") ?? "four";
  const prose = params.get("prose") === "1";
  const fixture = useMemo(() => {
    const f = endgameFixture(roomName);
    const bare = [...f.puzzle.acrossClues, ...f.puzzle.downClues].every(
      (c) => !c.text,
    );
    return prose && bare ? { ...f, puzzle: withProse(f.puzzle) } : f;
  }, [roomName, prose]);
  const as = params.get("as") ?? "member";
  const data = useMemo<EndgameData>(() => {
    if (as === "late") return { kind: "list", picks: fixture.picks };
    if (as === "nobody") return { kind: "rest" };
    if (as === "loading") return { kind: "loading" };
    return {
      kind: "play",
      keystrokes: fixture.keystrokes,
      picks: fixture.picks,
    };
  }, [as, fixture]);
  const [clock, setClock] = useState<number | null>(null);
  const heldTime = Number.parseInt(params.get("time") ?? "", 10);

  return (
    <div className="h-dvh md:p-4 flex flex-col overflow-hidden bg-background">
      <div className="relative flex-1 min-h-0 flex flex-col bg-panel overflow-hidden md:border md:border-border-strong md:rounded-3 md:shadow-sm">
        <GameToolbar
          title={params.get("title") ?? fixture.name}
          timer={formatDuration(
            Number.isNaN(heldTime)
              ? (clock ?? fixture.keystrokes.durationSeconds)
              : heldTime,
          )}
          done
          members={fixture.members}
          selfId={fixture.members[0]?.userId ?? null}
          shareUrl={null}
          onBack={() => window.location.assign("/")}
        />
        <Endgame
          gameId={`demo-${roomName}`}
          data={data}
          puzzle={fixture.puzzle}
          members={fixture.members}
          letters={fixture.letters}
          reactions={INERT_REACTIONS}
          reactionSet={DEFAULT_RESOLVED_REACTION_SET}
          clue={fixture.puzzle.acrossClues[0]}
          cursor={null}
          onClock={setClock}
        />
      </div>
    </div>
  );
}
