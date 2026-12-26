// The news along the foot of a waiting room, the same in every look. Where there is room for a few headlines
// they go round. A phone has room for one, which stands long enough to be read whole and then makes way for
// the next. Once the puzzle is ready there is a second left, so on a phone one short headline stands. It goes
// where art goes (looks/Art.tsx), so a screen reader hears none of it.
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { CSSProperties } from "react";
import type { RoomShown, Step } from "../../look";
import { useAwake } from "../../useAwake";
import { newsOf } from "./dealing";
import "@fontsource/saira-extra-condensed/latin-800.css";
import "./news.css";

/** How long one stands: about as long as a scene of the wait (scenes.ts). */
export const STANDS_MS = 5_400;

/** The app's own line between a phone and a desk (styles.css). */
const PHONE = "(max-width: 47.99rem)";
const hear = (changed: () => void): (() => void) => {
  const media = window.matchMedia(PHONE);
  media.addEventListener("change", changed);
  return () => media.removeEventListener("change", changed);
};
const isPhone = (): boolean => window.matchMedia(PHONE).matches;

export interface NewsShown {
  readonly step: Step;
  readonly deal: number;
  /** Less motion: one headline for each step. */
  readonly still: boolean;
}

/** What every look has along its foot. The next ask has other news from the start. */
export const News = ({ step, deal, still }: RoomShown) => (
  <NewsStrip key={deal} step={step} deal={deal} still={still} />
);

export function NewsStrip(shown: NewsShown) {
  const phone = useSyncExternalStore(hear, isPhone);
  const stands = shown.still || (phone && shown.step === "ready");
  return (
    <div className="slop-news">
      <strong>
        Slop <br />
        news
      </strong>
      <div>
        {phone || stands ? (
          <Headline {...shown} stands={stands} />
        ) : (
          <Round {...shown} key={shown.step} />
        )}
      </div>
    </div>
  );
}

/** Twice over, so that it can go round without a gap. */
function Round({ step, deal }: NewsShown) {
  const lines = useMemo(() => newsOf(step, deal), [step, deal]);
  const long = lines.join("").length;
  return (
    <div style={{ "--takes": `${Math.round(long * 0.13)}s` } as CSSProperties}>
      {[...lines, ...lines].map((line, i) => (
        <span key={i}>{line}</span>
      ))}
    </div>
  );
}

interface Turn {
  readonly step: Step;
  readonly n: number;
}
function Headline({
  step,
  deal,
  still,
  stands,
}: NewsShown & { stands: boolean }) {
  const [state, setState] = useState<{ on: Turn; was: Turn | null }>({
    on: { step, n: 0 },
    was: null,
  });
  let now = state;
  if (state.on.step !== step) {
    now = { on: { step, n: 0 }, was: state.on };
    // Taken in during the render that brings it, so no headline is a step behind.
    setState(now);
  }
  const { on, was } = now;
  const awake = useAwake();
  const goes = awake && !stands;
  useEffect(() => {
    if (!goes) return;
    const timer = setTimeout(
      () => setState({ on: { step: on.step, n: on.n + 1 }, was: on }),
      STANDS_MS,
    );
    return () => clearTimeout(timer);
  }, [goes, on]);
  const lineAt = (turn: Turn): string => {
    const lines = newsOf(turn.step, deal);
    return lines[turn.n % lines.length]!;
  };
  const says = lineAt(on);
  const said = was === null || still ? says : lineAt(was);
  return (
    <>
      {said !== says && <Line key={said} says={said} was />}
      <Line key={says} says={says} />
    </>
  );
}

/** Whole, however narrow the phone: a long one is a little smaller (news.css). */
const Line = ({ says, was = false }: { says: string; was?: boolean }) => (
  <p
    data-was={was || undefined}
    style={{ "--long": says.length } as CSSProperties}
  >
    {says}
  </p>
);
