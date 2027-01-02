// How hard the clue in the field is, under what is done with the clue. Pressed again, a choice is taken back.
import { useId } from "react";
import { Copy } from "@crossy/copy/studio";
import { SegmentedOption, SegmentedTrack } from "@/components/ui/segmented";
import { difficultyText } from "./marks";
import { useClueDesk } from "./useClueDesk";

const text = Copy.studioClues;

export function DifficultyChoice() {
  const { act, clue, editable } = useClueDesk();
  const label = useId();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span id={label} className="text-ui font-medium">
        {text.difficulty.label}
      </span>
      <SegmentedTrack
        role="group"
        aria-labelledby={label}
        className="flex-wrap"
      >
        {([1, 2, 3] as const).map((level) => {
          const on = clue?.difficulty === level;
          return (
            <SegmentedOption
              key={level}
              chosen={on}
              aria-pressed={on}
              disabled={!editable || clue === null}
              onClick={() => act.setDifficulty(on ? null : level)}
            >
              {difficultyText(level)}
            </SegmentedOption>
          );
        })}
      </SegmentedTrack>
    </div>
  );
}
