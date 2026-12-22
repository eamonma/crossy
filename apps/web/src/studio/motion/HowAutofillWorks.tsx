// "How autofill works": six sentences over a small grid that plays a recorded run. With less motion
// asked for, nothing plays by itself: Next and Back go through it.
import { useMemo, useState } from "react";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSource } from "../../grid/source";
import { useReducedMotion } from "../../ui/settings/useReducedMotion";
import type { Drawing } from "./conductor";
import { EXPLAIN_STEPS, Explaining } from "./explaining";
import { unpackRun } from "./recorded/format";
import type { PackedRun } from "./recorded/format";
import small from "./recorded/small.json";
import { StageCanvas } from "./StageCanvas";
import "./motion.css";

const words = Copy.studioMotion.explain;
const { replay } = Copy.studioMotion;
const SENTENCES = [
  words.words,
  words.hardest,
  words.goesIn,
  words.crossings,
  words.deadEnd,
  words.rest,
];

export function HowAutofillWorks({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{words.title}</DialogTitle>
        </DialogHeader>
        <Playing />
      </DialogContent>
    </Dialog>
  );
}

function Playing() {
  const still = useReducedMotion();
  const [it] = useState(
    () =>
      new Explaining(unpackRun(small as unknown as PackedRun), {
        playing: !still,
      }),
  );
  const { step, playing } = useSource(it.state);
  const drawing = useMemo<Drawing>(
    () => ({
      scene: it.scene,
      whole: true,
      // With less motion a step is there at once: a long step of the clock is every ease's end.
      tick: (ms) => it.tick(still ? 3000 : Math.min(ms, 50)),
    }),
    [it, still],
  );
  return (
    <>
      <div className="st-explain-grid" aria-hidden>
        <StageCanvas drawing={drawing} leaving={false} />
      </div>
      <p className="st-explain-said" aria-live="polite">
        {SENTENCES[step]}
      </p>
      <DialogDescription>{words.real}</DialogDescription>
      <DialogFooter className="items-center sm:justify-between">
        <ol className="st-explain-dots" aria-hidden>
          {SENTENCES.map((_, i) => (
            <li key={i} data-on={i === step || undefined} />
          ))}
        </ol>
        <span className="sr-only">
          {words.step({ step: step + 1, steps: EXPLAIN_STEPS })}
        </span>
        <div className="flex gap-2">
          <Button
            variant="ghost"
            size="lg"
            disabled={step === 0}
            onClick={() => it.go(step - 1)}
          >
            {words.back}
          </Button>
          <Button
            variant="ghost"
            size="lg"
            disabled={step === EXPLAIN_STEPS - 1}
            onClick={() => it.go(step + 1)}
          >
            {words.next}
          </Button>
          {!still && (
            <Button
              variant="outline"
              size="lg"
              onClick={() => (playing ? it.pause() : it.play())}
            >
              {playing ? replay.pause : replay.play}
            </Button>
          )}
        </div>
      </DialogFooter>
    </>
  );
}
