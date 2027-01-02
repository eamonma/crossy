// The theme entries as a list, for what a maker looks at most: how long each one is, and which are not in
// the grid yet. What is not in the grid comes first, and of that what never can be.
import { useState } from "react";
import { Copy } from "@crossy/copy/studio";
import { starsIn } from "@crossy/clues";
import { noGridYet, samePlace, setStars } from "@crossy/studio-desk";
import { Button } from "@/components/ui/button";
import { useStudio } from "../contracts";
import type { PanelProps } from "../contracts";
import { SectionHead } from "../parts/Head";
import { ThemeEntry } from "./ThemeEntry";
import type { ThemeRow } from "./ThemeEntry";
import { useSelected } from "./useSelected";

const text = Copy.studioWords.theme;

export function ThemeList({
  rows,
  stops,
  onLine,
  ...props
}: PanelProps & {
  rows: readonly ThemeRow[];
  /** The one that keeps a grid from being built. */
  stops: ThemeRow | undefined;
  /** Its line, as the line comes and goes. */
  onLine: (line: HTMLElement | null) => void;
}) {
  const { studio, services } = props;
  const view = useStudio(studio, (s) => s.view);
  const selected = useSelected(studio);
  const [open, setOpen] = useState<string | null>(null);
  const fresh = noGridYet(view.numbers);
  const placed = rows.filter(({ at }) => at !== undefined);
  const waiting = rows
    .filter(({ at }) => at === undefined)
    .sort((a, b) => Number(b.tooLong) - Number(a.tooLong));
  const list = (some: readonly ThemeRow[], name: string) => (
    <ul aria-label={name}>
      {some.map((row) => (
        <ThemeEntry
          key={row.letters}
          ref={row === stops ? onLine : undefined}
          {...{ studio, services, row, view }}
          current={
            row.at !== undefined &&
            selected !== undefined &&
            samePlace(selected, row.at)
          }
          open={open === row.letters}
          offers={!fresh}
          onOpen={(on) => setOpen(on ? row.letters : null)}
        />
      ))}
    </ul>
  );
  // Before there is a grid there is nothing to tell apart.
  if (fresh && placed.length === 0) return list(waiting, text.list);
  return (
    <div className="flex flex-col gap-5">
      {waiting.length > 0 && (
        <section>
          <SectionHead count={waiting.length}>{text.notInGrid}</SectionHead>
          {list(waiting, text.notInGrid)}
        </section>
      )}
      {placed.length > 0 && (
        <section>
          <SectionHead count={placed.length}>{text.placed}</SectionHead>
          {list(placed, text.placed)}
          <Stars {...props} />
        </section>
      )}
    </div>
  );
}

/** Stars on the theme clues, once there is one to put a star on. */
function Stars({ studio, services: { newId } }: PanelProps) {
  const view = useStudio(studio, (s) => s.view);
  const answers = useStudio(studio, (s) => s.document.answers);
  const editable = useStudio(studio, (s) => s.editable);
  const { without, starred } = starsIn(view.entries, answers);
  if (without.length + starred.length === 0) return null;
  const on = without.length > 0;
  return (
    <Button
      variant="secondary"
      className="mt-2"
      disabled={!editable}
      onClick={() => setStars(studio, on, newId)}
    >
      {on ? Copy.studioClues.stars.add : Copy.studioClues.stars.remove}
    </Button>
  );
}
