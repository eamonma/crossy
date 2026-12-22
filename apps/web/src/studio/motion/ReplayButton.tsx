// Replay, for the card in a panel that says how autofill ended. While it can be seen, the bar under
// the grid does not say the same thing again, so there is one Replay on screen.
import { useEffect, useRef } from "react";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import { useSource } from "../../grid/source";
import { useReducedMotion } from "../../ui/settings/useReducedMotion";
import type { AutofillSession } from "../contracts";
import { conductorFor } from "./conductor";
import type { Conductor } from "./conductor";

const words = Copy.studioMotion;

export function ReplayButton({ autofill }: { autofill: AutofillSession }) {
  const conductor = conductorFor(autofill);
  return conductor === null ? null : (
    <Replay autofill={autofill} conductor={conductor} />
  );
}

/** Put beside a panel's own words about autofill at work: a later fill is then not said twice. */
export function SaidHere({ autofill }: { autofill: AutofillSession }) {
  const conductor = conductorFor(autofill);
  const ref = useSeen(conductor);
  return <span ref={ref} className="st-replay" />;
}

function Replay({
  autofill,
  conductor,
}: {
  autofill: AutofillSession;
  conductor: Conductor;
}) {
  const can = useSource(
    autofill.run,
    (run) => run.status === "ended" && run.replayable && run.placed,
  );
  const steps = useSource(conductor.steps);
  const still = useReducedMotion();
  const ref = useSeen(conductor);
  return (
    <span ref={ref} className="st-replay">
      {can && (
        <Button
          variant="secondary"
          size="lg"
          onClick={still ? () => conductor.steps.set(!steps) : conductor.replay}
          aria-expanded={still ? steps : undefined}
        >
          {!still
            ? words.bar.replay
            : steps
              ? words.steps.hide
              : words.steps.show}
        </Button>
      )}
    </span>
  );
}

/** Tell the conductor for as long as this can be seen. */
function useSeen(conductor: Conductor | null) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el === null || conductor === null) return;
    let seen = false;
    const say = (now: boolean) => {
      if (now === seen) return;
      seen = now;
      const { saidElsewhere } = conductor;
      saidElsewhere.set(saidElsewhere.read() + (now ? 1 : -1));
    };
    // A panel behind a tab stays mounted and has no size.
    const look = () => say(el.getClientRects().length > 0);
    look();
    const sizes =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(look);
    sizes?.observe(el);
    return () => {
      sizes?.disconnect();
      say(false);
    };
  }, [conductor]);
  return ref;
}
