// A full board that is wrong, as somebody solving is told of it (design/check-vote/UX.md U12): one line over the
// reactions with Check puzzle on it, until the first letter or move, and then small beside them. When it stands is
// rule.ts's to say. LiveApp places what this returns.
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { CheckCircledIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import type { Puzzle } from "../../domain/types";
import type { GameStore } from "../../store/gameStore";
import { CheckConfirmDialog } from "../checkVote/CheckConfirmDialog";
import type { CheckControl } from "../checkVote/useRoomVote";
import { FirstThatFits } from "../FirstThatFits";
import { emptyPlayableCount } from "../roomActions";
import { TrayCard } from "../TrayCard";
import { TraySmall } from "../TraySmall";
import { useFocusLost } from "../useFocusLost";
import { readFullBoard } from "./rule";
import type { FullBoard, FullBoardReading } from "./rule";
import "./fullBoard.css";

const words = Copy.check.full;

type Squares = Pick<Puzzle, "cols" | "rows" | "blocks">;

const readingOf = (
  store: GameStore,
  { cols, rows, blocks }: Squares,
): FullBoardReading => ({
  status: store.status,
  // A square this person has just cleared is empty before the room says so.
  full:
    emptyPlayableCount(cols * rows, blocks, (cell) =>
      store.renderValue(cell) === null ? null : store.sequencedValue(cell),
    ) === 0,
  lastLetter: store.lastLetterFullButWrong,
  waiting: store.overlay.length > 0,
  vote: store.checkVote !== null,
  marks: store.checkedWrongCells.size > 0,
});

/** Whether the words stand, read at every event: a square cleared and filled between two paints counts. */
function useSays(store: GameStore, puzzle: Squares): boolean {
  const [says, setSays] = useState(false);
  useEffect(() => {
    let now: FullBoard = "quiet";
    const read = (): void => {
      now = readFullBoard(now, readingOf(store, puzzle));
      setSays(now === "says");
    };
    read();
    return store.subscribe(read);
  }, [store, puzzle]);
  return says;
}

export function useFullBoard({
  store,
  puzzle,
  cursor,
  control,
  focusBoard,
}: {
  store: GameStore;
  puzzle: Squares;
  /** Where this person is: another square or direction is them going on. Null for whoever only watches, who is
   * not told. */
  cursor: object | null;
  control: Pick<CheckControl, "onCheckPuzzle" | "solo">;
  focusBoard: () => void;
}): {
  readonly line: ReactNode;
  readonly small: ReactNode;
  /** What a screen reader hears, once. */
  readonly announce: string;
  /** The question before a check by somebody who is alone. */
  readonly dialog: ReactNode;
} {
  const says = useSays(store, puzzle) && cursor !== null;
  const [small, setSmall] = useState(false);
  const [asking, setAsking] = useState(false);

  // What they type and where they go is theirs: the line steps aside, and the press does what it does.
  const at = useRef(cursor);
  const typed = store.overlay.length > 0;
  useEffect(() => {
    if (!says) setSmall(false);
    else if (typed || at.current !== cursor) setSmall(true);
    at.current = cursor;
  }, [says, typed, cursor]);

  const check = (): void => {
    if (control.solo) setAsking(true);
    else control.onCheckPuzzle();
  };
  return {
    line:
      says && !small ? (
        <FullBoardLine
          onCheck={check}
          // The same press twice asks once.
          asked={store.pendingVote !== null}
          onFocusLost={focusBoard}
        />
      ) : null,
    small:
      says && small ? <SmallFullBoard onOpen={() => setSmall(false)} /> : null,
    announce: says ? words.notRight : "",
    dialog: (
      <CheckConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        onCheckPuzzle={control.onCheckPuzzle}
        returnFocus={focusBoard}
      />
    ),
  };
}

function FullBoardLine({
  onCheck,
  asked,
  onFocusLost,
}: {
  onCheck: () => void;
  asked: boolean;
  onFocusLost: () => void;
}) {
  const ref = useFocusLost<HTMLDivElement>(onFocusLost);
  return (
    <TrayCard
      ref={ref}
      data-part="full-board"
      className="flare-line max-w-xl gap-3 py-1 pr-1.5 pl-3"
    >
      <FirstThatFits className="font-medium text-text">
        <p className="m-0 whitespace-nowrap">{words.notRight}</p>
        <p className="full-board-two m-0 text-caption">{words.notRight}</p>
        <p className="m-0 text-caption">{words.short}</p>
        {/* A narrow phone at the largest text has room for the button alone. */}
        <span />
      </FirstThatFits>
      <Button
        variant="secondary"
        size="sm"
        disabled={asked}
        // The board keeps the keyboard.
        onMouseDown={(e) => e.preventDefault()}
        onClick={onCheck}
      >
        {Copy.check.action}
      </Button>
    </TrayCard>
  );
}

/** What is left once they go on. Pressing it opens the line, and asks nobody anything. */
function SmallFullBoard({ onOpen }: { onOpen: () => void }) {
  return (
    <TraySmall
      data-full-board-small
      aria-label={words.notRight}
      title={words.notRight}
      onClick={onOpen}
    >
      <CheckCircledIcon aria-hidden />
    </TraySmall>
  );
}
