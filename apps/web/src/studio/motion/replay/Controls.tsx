// The controls of a replay: play and pause, a step back and forward, the next word that doesn't
// work, the line to drag, and the way out.
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PauseIcon,
  PlayIcon,
} from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import { Figures } from "../../Figures";
import { RunLine } from "./RunLine";
import { Spoken } from "./Part";
import type { Shown } from "./Part";

const words = Copy.studioMotion.replay;

export function Controls({
  replay,
  state,
  onEnd,
  says = false,
}: Shown & {
  onEnd: () => void;
  /** There is no other place for the sentence. */
  says?: boolean;
}) {
  const { run } = replay;
  const { playing, over, following, moment, sentence } = state;
  const play = useRef<HTMLButtonElement>(null);
  // It takes the keyboard wherever it was started from, and again when the button that had it went
  // with its step. The bar gives it back.
  useEffect(() => play.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    if (document.activeElement === document.body)
      play.current?.focus({ preventScroll: true });
  }, [state]);
  const height =
    following !== null
      ? words.wordsLeftFor({ entry: run.nameOf(following.slot) })
      : run.build === null
        ? words.wordsInGrid
        : words.squaresThenWords;
  return (
    <div className="rp-controls">
      <Button
        ref={play}
        size="icon-lg"
        aria-label={playing ? words.pause : over ? words.again : words.play}
        onClick={() => replay.toggle()}
      >
        {playing ? <PauseIcon /> : <PlayIcon />}
      </Button>
      <Quiet
        name={words.back}
        off={moment.step < 0}
        onPress={() => replay.hop(-1)}
      >
        <ChevronLeftIcon />
      </Quiet>
      <Quiet name={words.next} off={over} onPress={() => replay.hop(1)}>
        <ChevronRightIcon />
      </Quiet>
      <Quiet
        name={words.nextDead}
        off={over}
        onPress={() => replay.hopToDead(1)}
      >
        {/* The mark the grid has where words run out. */}
        <span className="rp-zero" aria-hidden>
          0
        </span>
      </Quiet>
      <div className="rp-run">
        <RunLine {...{ replay, state }} />
        <p>
          <span data-said={says || undefined}>{says ? sentence : height}</span>
          <span>
            <Figures>
              {words.at({ step: moment.step + 1, steps: run.steps })}
            </Figures>
          </span>
        </p>
      </div>
      {says && <Spoken {...state} />}
      <Button variant="outline" size="lg" onClick={onEnd}>
        {words.end}
      </Button>
    </div>
  );
}

function Quiet({
  name,
  off,
  onPress,
  children,
}: {
  name: string;
  off: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      variant="ghost"
      size="icon-lg"
      aria-label={name}
      title={name}
      // Not `disabled`, which would take the keyboard from whoever is on it.
      aria-disabled={off}
      onClick={() => !off && onPress()}
    >
      {children}
    </Button>
  );
}
