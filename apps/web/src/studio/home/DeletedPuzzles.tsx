// What was deleted in the last 30 days, a press away.
import { useState } from "react";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import { LIST_ROW, LIST_ROW_ART, LIST_ROW_NAME } from "../../ui/listRow";
import { Silhouette } from "../../ui/Silhouette";
import type { PuzzleSummary } from "../contracts";
import { KEEP_DELETED_MS } from "../storage/deviceRepository";
import { maskOf, titleOf } from "./PuzzleRows";

const words = Copy.studio.trash;
const DAY_MS = 24 * 60 * 60 * 1000;

export function DeletedPuzzles({
  puzzles,
  now,
  onRestore,
}: {
  puzzles: readonly PuzzleSummary[];
  now: number;
  onRestore: (puzzle: PuzzleSummary) => void;
}) {
  const [shown, setShown] = useState(false);
  if (puzzles.length === 0) return null;
  const daysLeft = ({ deletedAt }: PuzzleSummary): number =>
    Math.max(1, Math.ceil((deletedAt! + KEEP_DELETED_MS - now) / DAY_MS));
  return (
    <section className="flex flex-col items-start gap-3">
      <Button
        type="button"
        variant="quietLink"
        aria-expanded={shown}
        onClick={() => setShown(!shown)}
      >
        {shown ? words.hide : words.show({ count: puzzles.length })}
      </Button>
      {shown && (
        <ul className="m-0 w-full list-none p-0" aria-label={words.title}>
          {puzzles.map((puzzle) => (
            <li key={puzzle.id} className={LIST_ROW}>
              <Silhouette
                mask={maskOf(puzzle)}
                muted
                className={LIST_ROW_ART}
              />
              <div className="min-w-0 flex-1 py-1 lg:py-0">
                <span className={LIST_ROW_NAME}>{titleOf(puzzle)}</span>
                <span className="block text-caption text-text-muted">
                  {words.left({ days: daysLeft(puzzle) })}
                </span>
              </div>
              <Button
                type="button"
                variant="secondary"
                aria-label={words.restoreNamed({ title: titleOf(puzzle) })}
                onClick={() => onRestore(puzzle)}
              >
                {words.restore}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
