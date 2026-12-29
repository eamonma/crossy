// What a crew has solved, newest first: the puzzle's pattern over a bar of its people's colours, how
// long it took and who was there. INV-6: a pattern and never a letter, since some of these were solved
// without the reader, who may still want to solve them. Only a room the reader has a seat in opens.
import { useState } from "react";
import type { CSSProperties } from "react";
import type { CrewGames, CrewPerson, CrewPuzzleSolved } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { MinusCircledIcon } from "@radix-ui/react-icons";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ErrorLine } from "../ui/ErrorLine";
import { relativeTime } from "../ui/homeData";
import { joinList } from "../ui/listJoin";
import { Silhouette } from "../ui/Silhouette";
import { useTheme } from "../ui/useTheme";
import type { WhyNot } from "./api";
import { CrewFaces } from "./CrewFaces";
import { crewColor } from "./CrewTable";
import { calledAtTable, puzzleName, sayTime, sayWhyNot } from "./words";

const C = Copy.crews.page.together;

export function PuzzlesTogether({
  games,
  people,
  you,
  now,
  onOlder,
  onRoom,
  onRemove,
}: {
  games: CrewGames;
  people: readonly CrewPerson[];
  you: string;
  now: Date;
  onOlder: () => Promise<WhyNot | null>;
  onRoom: (gameId: string) => void;
  /** Ask whether to take a puzzle out of the crew, for a reader who may. */
  onRemove: (game: CrewPuzzleSolved) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  async function older(): Promise<void> {
    setBusy(true);
    setRefused(null);
    const why = await onOlder();
    setBusy(false);
    if (why !== null) setRefused(sayWhyNot(why));
  }
  return (
    <section aria-labelledby="crew-together">
      <h2 id="crew-together" className="text-body font-semibold">
        {C.title}
      </h2>
      <ul className="crew-rows">
        {games.games.map((game) => (
          <li key={game.gameId} className="crew-solved">
            {game.open ? (
              <button
                type="button"
                className="crew-row"
                onClick={() => onRoom(game.gameId)}
              >
                <SolvedRow {...{ game, people, you, now }} />
              </button>
            ) : (
              <div className="crew-row">
                <SolvedRow {...{ game, people, you, now }} />
              </div>
            )}
            {game.canRemovePuzzle && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-lg"
                    aria-label={Copy.crews.page.removePuzzleNamed({
                      puzzle: puzzleName(game),
                    })}
                    onClick={() => onRemove(game)}
                  >
                    <MinusCircledIcon />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{Copy.crews.page.removePuzzle}</TooltipContent>
              </Tooltip>
            )}
          </li>
        ))}
      </ul>
      {refused !== null && <ErrorLine role="alert">{refused}</ErrorLine>}
      {games.nextBefore !== null && (
        <Button
          variant="quietLink"
          className="mt-1"
          disabled={busy}
          onClick={() => void older()}
        >
          {C.more}
        </Button>
      )}
    </section>
  );
}

function SolvedRow({
  game,
  people,
  you,
  now,
}: {
  game: CrewPuzzleSolved;
  people: readonly CrewPerson[];
  you: string;
  now: Date;
}) {
  const dark = useTheme().theme === "dark";
  const ago = relativeTime(game.completedAt, now);
  const called = calledAtTable(people);
  const by = people.filter((person) => game.by.includes(person.userId));
  const names = [
    ...by.map((person) =>
      person.userId === you ? Copy.crews.you : called.get(person.userId)!,
    ),
    ...(game.others > 0 ? [C.others({ count: game.others })] : []),
  ];
  return (
    <>
      <span className="flex shrink-0 flex-col gap-0.5">
        <Silhouette mask={game.mask} className="crew-row-puzzle" />
        <span className="crew-bar" aria-hidden>
          {by.map((person) => (
            <span
              key={person.userId}
              style={
                { "--person": crewColor(person.slot, dark) } as CSSProperties
              }
            />
          ))}
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-ui font-semibold text-text">
          {puzzleName(game)}
        </span>
        <span className="block text-caption text-text-muted">
          {game.seconds === null
            ? C.solved({ ago })
            : C.solvedIn({ ago, time: sayTime(game.seconds) })}
        </span>
      </span>
      <CrewFaces
        ids={game.by}
        people={people}
        you={you}
        others={game.others}
        max={4}
        label={C.by({ names: joinList(names) })}
      />
    </>
  );
}
