// A full board that is wrong, as somebody solving is told of it (design/check-vote/UX.md U12): one line over the
// reactions with Check puzzle on it, until the first letter or move, and then small beside them. When it stands is
// rule.ts's to say. LiveApp places what this returns.
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { CheckCircledIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import type { GameStore } from "../../store/gameStore";
import { CheckConfirmDialog } from "../checkVote/CheckConfirmDialog";
import { HoldButton } from "../checkVote/HoldButton";
import type { CheckControl } from "../checkVote/useRoomVote";
import { FirstThatFits } from "../FirstThatFits";
import { TrayCard } from "../TrayCard";
import { TraySmall } from "../TraySmall";
import { useFocusLost } from "../useFocusLost";
import { useSays } from "./useSays";
import type { Squares } from "./useSays";
import "./fullBoard.css";

const words = Copy.check.full;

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

  const press = (compact: boolean): ReactNode => (
    <CheckPress
      compact={compact}
      // The same press twice asks once.
      asked={store.pendingVote !== null}
      onPress={control.solo ? () => setAsking(true) : null}
      onHeld={() => control.onCheckPuzzle()}
    />
  );
  return {
    line:
      says && !small ? (
        <FullBoardLine press={press} onFocusLost={focusBoard} />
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

/** Check puzzle beside the words: held where it asks the room, as in the clock's door, since it comes up where
 * somebody is typing. Somebody alone presses it, and is asked to confirm. */
function CheckPress({
  compact,
  asked,
  onPress,
  onHeld,
}: {
  /** A mark in place of its words. */
  compact: boolean;
  asked: boolean;
  /** Null where there is somebody to ask. */
  onPress: (() => void) | null;
  onHeld: () => void;
}) {
  const mark = compact ? <CheckCircledIcon aria-hidden /> : undefined;
  return onPress === null ? (
    <HoldButton
      label={Copy.check.action}
      face={mark}
      cue="under"
      disabled={asked}
      onComplete={onHeld}
    />
  ) : (
    <Button
      variant="secondary"
      size={compact ? "icon" : "sm"}
      aria-label={Copy.check.action}
      // The board keeps the keyboard.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onPress}
    >
      {mark ?? Copy.check.action}
    </Button>
  );
}

const WHOLE = <p className="full-board-two m-0 flex-1">{words.notRight}</p>;
const SHORT = <p className="m-0 min-w-min flex-1">{words.short}</p>;

/** The words come first. Where they and the button do not fit, the button is the one to get smaller, and only then
 * are the words fewer. */
function FullBoardLine({
  press,
  onFocusLost,
}: {
  press: (compact: boolean) => ReactNode;
  onFocusLost: () => void;
}) {
  const ref = useFocusLost<HTMLDivElement>(onFocusLost);
  const way = (said: ReactNode, compact = false): ReactNode => (
    <div className="flex items-center gap-3 text-caption font-medium text-text">
      {said}
      <div className="ml-auto flex shrink-0">{press(compact)}</div>
    </div>
  );
  return (
    <TrayCard
      ref={ref}
      data-part="full-board"
      className="flare-line h-auto min-h-10.5 max-w-xl py-0.75 pr-1 pl-3"
    >
      <FirstThatFits>
        {way(
          <p className="m-0 shrink-0 text-ui whitespace-nowrap">
            {words.notRight}
          </p>,
        )}
        {way(WHOLE)}
        {way(WHOLE, true)}
        {way(SHORT)}
        {way(SHORT, true)}
      </FirstThatFits>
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
