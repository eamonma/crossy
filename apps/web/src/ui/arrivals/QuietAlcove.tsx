// The empty rooms list (docs/design/brand.md, 2026-12-14: Quiet Alcove). Where the rooms would
// be, a framed window onto his cell: him asleep beside the lit gold seat, the line that says the
// list is empty, and New game under him. Hovering or focusing New game cracks one eye open; a
// press wakes him, he looks at the gold as it flares, and the new game opens. Reduce Motion: he
// sleeps still, and a press opens the new game at once.
import { SquareIcon } from "../SquareIcon";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { LazyCrosstopher } from "../../crosstopher/LazyCrosstopher";
import { useReducedMotion } from "../settings/useReducedMotion";
import { alcoveView } from "./arrivals";
import { useTakeStage } from "./onStage";
import { useEmptyWake } from "./useEmptyWake";

export function QuietAlcove({ onStart }: { onStart: () => void }) {
  useTakeStage();
  const reduce = useReducedMotion();
  const wake = useEmptyWake(reduce, onStart);
  const view = alcoveView(wake.phase, reduce);

  return (
    <div
      data-arrival="empty"
      className="flex flex-col items-center gap-5 px-5 py-8 text-center md:py-12"
    >
      <div
        aria-hidden
        className="alcove-window rounded-5 border border-border shadow-sm"
      >
        <LazyCrosstopher
          set="stub"
          lamp={view.lamp}
          expression={view.expression}
          gaze={view.gaze}
          followPointer={view.followPointer}
          align={[0.38, 0.5]}
          className="size-full"
        />
      </div>
      <p className="arrival-line m-0 text-body text-text-muted">
        {Copy.rooms.empty}
      </p>
      <Button
        variant="default"
        size="lg"
        className="h-11"
        onMouseEnter={wake.onIntent}
        onMouseLeave={wake.onBlur}
        onFocus={wake.onIntent}
        onBlur={wake.onBlur}
        onClick={wake.onStart}
      >
        <SquareIcon name="new" />
        {Copy.shell.nav.newGame}
      </Button>
    </div>
  );
}
