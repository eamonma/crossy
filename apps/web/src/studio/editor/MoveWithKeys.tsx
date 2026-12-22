import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import { placeInWords } from "../layout/moveWords";
import type { Place } from "../layout/moving";
import type { PanelId } from "../contracts";
import { Figures } from "../Figures";
import { panelTitle } from "../panels";

/** A panel being moved: what the desk shows until it is let go. */
export type Moving = {
  id: PanelId;
  places: readonly Place[];
  place: Place | null;
  /** Where the pointer is, in the desk; null when it is moved with the keys. */
  pointer: { x: number; y: number } | null;
};
/** Moving a panel without dragging it: the same places, one press at a time. */
export function MoveWithKeys({
  moving,
  onPick,
  onEnd,
}: {
  moving: Moving;
  onPick: (place: Place) => void;
  onEnd: (land: boolean) => void;
}) {
  const { places, place } = moving;
  const copy = Copy.studio.move;
  const i = places.indexOf(place!);
  const go = (to: number): void =>
    onPick(places[(to + places.length) % places.length]!);
  return (
    <div
      className="st-move"
      role="group"
      aria-label={copy.title({ panel: panelTitle(moving.id) })}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowDown") go(i + 1);
        else if (e.key === "ArrowLeft" || e.key === "ArrowUp") go(i - 1);
        else if (e.key === "Home") go(0);
        else if (e.key === "End") go(places.length - 1);
        else if (e.key === "Escape") onEnd(false);
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <b>{copy.title({ panel: panelTitle(moving.id) })}</b>
      <span className="st-move-where" role="status">
        <Figures>
          {copy.position({
            place: placeInWords(place!.target, panelTitle),
            n: i + 1,
            total: places.length,
          })}
        </Figures>
      </span>
      <Button
        variant="secondary"
        size="lg"
        aria-label={copy.previous}
        onClick={() => go(i - 1)}
      >
        ←
      </Button>
      <Button
        variant="secondary"
        size="lg"
        aria-label={copy.next}
        onClick={() => go(i + 1)}
      >
        →
      </Button>
      <Button size="lg" autoFocus onClick={() => onEnd(true)}>
        {copy.here}
      </Button>
      <Button variant="ghost" size="lg" onClick={() => onEnd(false)}>
        {copy.cancel}
      </Button>
    </div>
  );
}
