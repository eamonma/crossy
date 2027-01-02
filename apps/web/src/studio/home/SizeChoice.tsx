// One size a new puzzle can be, as a picture of its empty grid. The pictures are drawn at one scale, so a
// big grid is big.
import { ChoiceCard } from "@/components/ui/choice-card";
import { GridPicture } from "./GridPicture";
import { SIZES } from "./newPuzzle";

export function SizeChoice({
  name,
  checked,
  onChoose,
  side,
  label,
  note,
}: {
  name: string;
  checked: boolean;
  onChoose: () => void;
  /** Without one: a size to be typed. */
  side?: number;
  label: string;
  note?: string;
}) {
  return (
    <ChoiceCard
      name={name}
      checked={checked}
      onChange={onChoose}
      says={note}
      picture={
        <span className="flex size-8 items-end justify-center">
          {side === undefined ? (
            <span className="size-full border border-dashed border-border-dashed" />
          ) : (
            <span style={{ width: `${(100 * side) / SIZES.sunday}%` }}>
              <GridPicture
                puzzle={{ rows: side, cols: side, blocks: [], filled: [] }}
              />
            </span>
          )}
        </span>
      }
    >
      {label}
    </ChoiceCard>
  );
}
