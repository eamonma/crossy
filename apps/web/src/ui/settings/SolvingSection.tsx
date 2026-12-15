// Solving (design/settings/UX.md, "Solving"): the Route typing card, read top to bottom. The
// Skip filled squares switch with its value-dependent explanation, the route diagram, then the
// At the end of a word control with the selected option's explanation. Below a dashed rule, the
// Backspace into previous word switch, then the Space switches direction switch: plain toggles
// the trace does not draw (the trace only types). Off, Space clears the square and advances (the
// default); on, it switches between across and down. All four prefs are per browser and
// client-local (useNavPrefs) and apply live. No swipe section on web.
//
// Motion: still until touched. At rest the diagram is finished. Changing either typing setting
// plays the keystrokes once (about 640 ms per step), then rests; Replay replays. Nothing loops.
// The Backspace and Space switches never play. Under prefers-reduced-motion there is no playback and no
// Replay: the finished diagram is the design.
import { useEffect, useMemo, useState } from "react";
import { UpdateIcon } from "@radix-ui/react-icons";
import type { EndOfWord } from "../../input/prefs";
import { useNavPrefs } from "../useNavPrefs";
import { Switch } from "@/components/ui/switch";
import { Divider } from "../primitives";
import { Copy } from "@crossy/copy/web";
import { solvingCopyOf } from "./copy";
import { Section, Segmented } from "./layout";
import { RouteDiagram } from "./RouteDiagram";
import { routeTrace } from "./routeTrace";
import { useReducedMotion } from "./useReducedMotion";

const COPY = Copy.settings.solving;
const STEP_MS = 640;

export function SolvingSection() {
  const {
    prefs,
    setSkipFilledInWord,
    setEndOfWord,
    setBackspaceIntoPreviousWord,
    setSpace,
  } = useNavPrefs();
  const reduced = useReducedMotion();
  const steps = useMemo(() => routeTrace(prefs), [prefs]);

  // Playback position: null at rest (the finished diagram), else keystrokes played so far.
  const [at, setAt] = useState<number | null>(null);
  const [playId, setPlayId] = useState(0);

  useEffect(() => {
    if (playId === 0 || reduced) return;
    let played = 0;
    setAt(0);
    const timer = window.setInterval(() => {
      played += 1;
      if (played >= steps.length) {
        window.clearInterval(timer);
        setAt(null);
      } else setAt(played);
    }, STEP_MS);
    return () => window.clearInterval(timer);
  }, [playId, reduced, steps.length]);

  const play = (): void => {
    if (!reduced) setPlayId((n) => n + 1);
  };

  return (
    <Section id="solving" title={COPY.title} footer={COPY.footer}>
      <div className="mt-2 rounded-5 border border-border px-4 pb-4 sm:px-5">
        <div className="flex items-center gap-x-5 py-4">
          <div className="min-w-0 flex-1">
            <div
              id="skip-filled-label"
              className="text-body font-medium text-text"
            >
              {COPY.skipFilled.title}
            </div>
            <div className="mt-0.5 text-ui text-text-muted">
              {solvingCopyOf.skip(prefs.skipFilledInWord)}
            </div>
          </div>
          <Switch
            aria-labelledby="skip-filled-label"
            checked={prefs.skipFilledInWord}
            onCheckedChange={(on) => {
              setSkipFilledInWord(on);
              play();
            }}
          />
        </div>

        <div className="relative rounded-4 bg-background px-3 py-2 sm:px-4">
          <RouteDiagram
            steps={steps}
            at={reduced ? null : at}
            nextLabel={COPY.endOfWord.nextClue}
          />
          {!reduced && (
            <button
              type="button"
              onClick={play}
              className="absolute top-2 left-2 inline-flex items-center gap-1.5 rounded-3 px-2 text-caption font-medium text-text-muted transition-colors hover:bg-sand-3 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
              style={{ height: "1.75rem" }}
            >
              <UpdateIcon aria-hidden className="size-3" />
              {COPY.replay}
            </button>
          )}
        </div>

        <div className="pt-4">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <div
              id="end-of-word-label"
              className="min-w-[10rem] flex-1 text-body font-medium text-text"
            >
              {COPY.endOfWord.title}
            </div>
            <div className="ml-auto">
              <Segmented<EndOfWord>
                ariaLabelledBy="end-of-word-label"
                value={prefs.endOfWord}
                options={[
                  { value: "first-blank", label: COPY.endOfWord.firstBlank },
                  { value: "next-clue", label: COPY.endOfWord.nextClue },
                ]}
                onChange={(value) => {
                  if (value === prefs.endOfWord) return;
                  setEndOfWord(value);
                  play();
                }}
              />
            </div>
          </div>
          <p className="mt-2 mb-0 text-ui text-text-muted" aria-live="polite">
            {solvingCopyOf.end(prefs.endOfWord)}
          </p>
        </div>

        <Divider className="mt-4" />
        <div className="flex items-center gap-x-5 pt-4">
          <div className="min-w-0 flex-1">
            <div
              id="backspace-previous-word-label"
              className="text-body font-medium text-balance text-text"
            >
              {COPY.backspace.title}
            </div>
            <div
              id="backspace-previous-word-explanation"
              className="mt-0.5 text-ui text-text-muted"
            >
              {solvingCopyOf.backspace(prefs.backspaceIntoPreviousWord)}
            </div>
          </div>
          <Switch
            aria-labelledby="backspace-previous-word-label"
            aria-describedby="backspace-previous-word-explanation"
            checked={prefs.backspaceIntoPreviousWord}
            onCheckedChange={setBackspaceIntoPreviousWord}
          />
        </div>

        <div className="flex items-center gap-x-5 pt-4">
          <div className="min-w-0 flex-1">
            <div
              id="space-switches-direction-label"
              className="text-body font-medium text-balance text-text"
            >
              {COPY.space.title}
            </div>
            <div
              id="space-switches-direction-explanation"
              className="mt-0.5 text-ui text-text-muted"
            >
              {solvingCopyOf.space(prefs.space)}
            </div>
          </div>
          <Switch
            aria-labelledby="space-switches-direction-label"
            aria-describedby="space-switches-direction-explanation"
            checked={prefs.space === "switch-direction"}
            onCheckedChange={(on) =>
              setSpace(on ? "switch-direction" : "clear-and-advance")
            }
          />
        </div>
      </div>
    </Section>
  );
}
