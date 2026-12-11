// The endgame's review lab, behind `?demo=endgame`: the production surface (endgame/Endgame.tsx)
// on synthetic rooms, inside the same framed panel and under the same toolbar a real room
// wears, with no backend. It exists so every state can be looked at and measured without a
// finished game to hand. Query parameters pick the room and the state:
//
//   room=four | solo | sittings | seven | big     which synthetic room (endgameFixtures.ts)
//   as=member | late | nobody | loading           what the two routes answered: both, picks
//                                                 only (a later joiner), neither, not yet
//
// Light and dark follow the app's theme, and reduced motion follows the system's setting.
import { useMemo } from "react";
import { Endgame } from "../endgame/Endgame";
import type { EndgameData } from "../endgame/wire";
import { formatDuration } from "../ui/gameTime";
import { GameToolbar } from "../ui/GameToolbar";
import { endgameFixture } from "./endgameFixtures";

export function EndgameLab({ params }: { params: URLSearchParams }) {
  const fixture = endgameFixture(params.get("room") ?? "four");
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

  return (
    <div className="h-dvh md:p-4 flex flex-col overflow-hidden bg-background">
      <div className="relative flex-1 min-h-0 flex flex-col bg-panel overflow-hidden md:border md:border-border-strong md:rounded-3 md:shadow-sm">
        <GameToolbar
          title={fixture.name}
          timer={formatDuration(fixture.keystrokes.durationSeconds)}
          done
          members={fixture.members}
          selfId={fixture.members[0]?.userId ?? null}
          shareUrl={null}
          onBack={() => window.location.assign("/")}
        />
        <Endgame
          data={data}
          puzzle={fixture.puzzle}
          members={fixture.members}
          letters={fixture.letters}
        />
      </div>
    </div>
  );
}
