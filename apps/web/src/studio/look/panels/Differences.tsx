// Each way the picked thing differs from the board before, with the press that makes it the same again.
import type { Look } from "@crossy/protocol/studio";
import { Button } from "@/components/ui/button";
import type { Difference } from "../differences";
import { boardName, words } from "../words";

export function Differences({
  look,
  k,
  all,
  disabled,
  onUndo,
  onBoth,
}: {
  look: Look;
  k: number;
  all: readonly Difference[];
  disabled: boolean;
  onUndo: (difference: Difference) => void;
  /** The board before gets them as well. */
  onBoth?: () => void;
}) {
  if (all.length === 0) return null;
  const board = boardName(look, k - 1);
  return (
    <section className="sl-differs">
      <h3>{words.differs.from({ board })}</h3>
      <ul>
        {all.map((one) => (
          <li key={one.same}>
            <span>{one.word}</span>
            <Button
              variant="quietLink"
              disabled={disabled}
              onClick={() => onUndo(one)}
            >
              {one.same}
            </Button>
          </li>
        ))}
      </ul>
      {onBoth !== undefined && (
        <Button
          variant="secondary"
          size="lg"
          disabled={disabled}
          onClick={onBoth}
        >
          {words.differs.also({ board })}
        </Button>
      )}
    </section>
  );
}
