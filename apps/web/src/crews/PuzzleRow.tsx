// The puzzle that was just solved, and the crew it is in or can be added to: a row of its own above the next
// puzzle, for as long as the room has no crew (PROTOCOL.md section 12d, "At a finish"). An add is sent as it
// is pressed, since nobody is notified by it and a press held here would be lost with the page. Undo takes
// the puzzle out again.
import { useEffect, useRef, useState } from "react";
import type { CrewBrief, CrewOffered, RoomCrew } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { toast } from "@/components/ui/sonner";
import { Silhouette } from "../ui/Silhouette";
import { Confirm } from "./Confirm";
import type { Question } from "./Confirm";
import type { CrewsDesk } from "./desk";
import { Offer, Way } from "./FinishRow";
import { PUZZLE_TOAST } from "./puzzleToast";
import {
  askRemovePuzzle,
  sayAddButton,
  sayAddTo,
  sayJoined,
  whyNotAdded,
  whyNotRemoved,
  sayNotAdded,
} from "./puzzleWords";
import { calledAtTable, sayPeople } from "./words";

const C = Copy.crews.finish.puzzle;

/** A crew the puzzle can be added to, with who in it was not there. */
export interface OfferedCrew extends CrewOffered {
  readonly crew: CrewBrief;
}

export function PuzzleRow({
  desk,
  you,
  gameId,
  puzzle,
  mask,
  crew,
  offered,
  added,
  onAdded,
  onRemoved,
}: {
  desk: CrewsDesk;
  you: string;
  gameId: string;
  /** Its name. */
  puzzle: string;
  mask: readonly string[];
  /** The crew that has it, for a reader in that crew. */
  crew: RoomCrew | null;
  offered: readonly OfferedCrew[];
  /** The reader put it there at this finish, whatever they pressed. */
  added: boolean;
  onAdded: (crew: RoomCrew, by: "you" | "another") => void;
  onRemoved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  /** Somebody else's press was first, and to another of the reader's crews. */
  const [second, setSecond] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null);
  // The button that was pressed is gone, or was off while it worked. The keyboard goes on from here.
  const first = useRef<HTMLButtonElement>(null);
  const [pressed, setPressed] = useState(0);
  useEffect(() => {
    if (pressed > 0) first.current?.focus();
  }, [pressed]);

  async function add(to: CrewBrief): Promise<void> {
    setBusy(true);
    setRefused(null);
    setSecond(false);
    const answer = await desk.api.addPeople(to.crewId, {
      fromGameId: gameId,
      people: [],
    });
    setBusy(false);
    setPressed((n) => n + 1);
    if (!answer.ok) return setRefused(whyNotAdded(answer, puzzle, to, you));
    const { puzzleIn } = answer.value;
    // Another crew has it, and the reader is not in that one. Nothing is said of a crew.
    if (puzzleIn === null) return setRefused(sayNotAdded(puzzle, to, you));
    const mine = puzzleIn.crewId === to.crewId;
    setSecond(!mine);
    onAdded(puzzleIn, mine ? "you" : "another");
    desk.reload();
  }

  /** Resolves to why not, or null once it is out. */
  async function takeOut(from: RoomCrew): Promise<string | null> {
    const answer = await desk.api.removePuzzle(from.crewId, gameId);
    if (!answer.ok) return whyNotRemoved(answer, puzzle);
    setSecond(false);
    onRemoved();
    desk.reload();
    return null;
  }
  async function undo(from: RoomCrew): Promise<void> {
    setBusy(true);
    setRefused(null);
    const why = await takeOut(from);
    setBusy(false);
    setPressed((n) => n + 1);
    setRefused(why);
  }

  const picture = <Silhouette mask={mask} className="crew-finish-puzzle" />;
  const dialog = (
    <Confirm question={question} onClose={() => setQuestion(null)} />
  );
  if (crew !== null) {
    // Nothing the reader can do about it, and nothing they have not been told.
    if (!added && !second && !crew.canRemovePuzzle) return dialog;
    return (
      <>
        <Offer
          title={sayJoined(puzzle, crew, you)}
          body={second ? C.first({ puzzle }) : ""}
          picture={picture}
          refused={refused}
        >
          {crew.canRemovePuzzle &&
            (added ? (
              <Way
                does
                back
                ref={first}
                disabled={busy}
                onClick={() => void undo(crew)}
              >
                {Copy.crews.said.undo}
              </Way>
            ) : (
              <Way
                does
                quiet
                ref={first}
                disabled={busy}
                onClick={() =>
                  setQuestion(
                    askRemovePuzzle(puzzle, crew, you, async () => {
                      const why = await takeOut(crew);
                      if (why === null) {
                        toast({
                          id: PUZZLE_TOAST,
                          tone: "neutral",
                          message: Copy.crews.said.puzzleRemoved({ puzzle }),
                        });
                        setPressed((n) => n + 1);
                      }
                      return why;
                    }),
                  )
                }
              >
                {Copy.crews.page.removePuzzle}
              </Way>
            ))}
        </Offer>
        {dialog}
      </>
    );
  }

  const [one] = offered;
  if (one === undefined) return dialog;
  const anyMissing = offered.some(({ missing }) => missing.length > 0);
  return (
    <>
      <Offer
        title={
          offered.length === 1
            ? sayAddTo(puzzle, one.crew, you)
            : C.titleMany({ puzzle })
        }
        body={
          !anyMissing
            ? ""
            : offered.length > 1
              ? C.bodyMany
              : C.body({
                  names: sayPeople(
                    one.missing,
                    calledAtTable(one.crew.people),
                    null,
                  ),
                })
        }
        picture={picture}
        refused={refused}
      >
        {offered.map((each, i) => (
          <Way
            does
            key={each.crewId}
            ref={i === 0 ? first : undefined}
            disabled={busy}
            onClick={() => void add(each.crew)}
          >
            {sayAddButton(each.crew, you)}
          </Way>
        ))}
      </Offer>
      {dialog}
    </>
  );
}
