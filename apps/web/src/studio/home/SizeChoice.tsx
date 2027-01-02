// One size a new puzzle can be, as a picture of its empty grid. The pictures are drawn at one scale, so a
// big grid is big.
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
    <label className="st-size focus-host">
      <input
        type="radio"
        className="sr-only"
        name={name}
        checked={checked}
        onChange={onChoose}
      />
      <span className="st-size-picture" aria-hidden>
        {side === undefined ? (
          <span className="st-size-any" />
        ) : (
          <span style={{ width: `${(100 * side) / SIZES.sunday}%` }}>
            <GridPicture
              puzzle={{ rows: side, cols: side, blocks: [], filled: [] }}
            />
          </span>
        )}
      </span>
      <span className="text-ui font-medium">{label}</span>
      {note !== undefined && (
        <span className="text-caption text-text-muted">{note}</span>
      )}
    </label>
  );
}
