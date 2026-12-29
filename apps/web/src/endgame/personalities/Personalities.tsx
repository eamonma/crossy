// What everyone was like, as the log's own last rows, once the ceremony is over and on every later visit
// (design/post-game/PERSONALITIES.md). A row of the solve has its time in the margin. One of these has a
// square of the board there, in that person's colour with their initial in it: the margin says when, and at
// the end it says who. Yours is set as a moment is, a headline over its counted line. One press on Everyone
// brings in the rest, a row each, and one on Only you, the same button, puts them away.
//
// The whole row is the button. Pressed, it lights that person's squares, everybody else's words step back,
// and their counted line opens under them; pressed again it puts the board back. On a desk, pointing at a row
// lights them too. One person's line is on the page at a time, yours until somebody is pressed, so two
// people's numbers are never on screen together. Colour is never the only sign of who: a row says a name.
//
// Someone who placed nothing reads everyone else's straight away.
import { Copy } from "@crossy/copy/web";
import { initialOf } from "@crossy/protocol";
import { ChevronDownIcon } from "@radix-ui/react-icons";
import { useEffect, useId, useRef } from "react";
import type { CSSProperties, PointerEvent } from "react";
import { Button } from "@/components/ui/button";
import { useRoomBits } from "../roomBits";
import { bind } from "../textParts";
import { theirs, yours } from "./sentence";
import type { SaidPersonality } from "./reader";
import type { PersonalitiesView } from "./usePersonalities";
import "./personalities.css";

export function Personalities({ view }: { view: PersonalitiesView }) {
  const { people } = useRoomBits();
  const hint = useId();
  const { mine, others, tonight, pressed } = view;
  const nameOf = (id: string): string =>
    people.nameOf(id) ?? Copy.common.someone;
  const open = view.open || mine === null;
  const root = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const closes = mine !== null && others.length > 0 && view.open;
  const toggle = useRef(view.toggle);
  toggle.current = view.toggle;
  useEffect(() => {
    if (!closes) return;
    const onKey = (e: globalThis.KeyboardEvent): void => {
      const el = root.current;
      if (e.key !== "Escape" || e.defaultPrevented || el === null) return;
      // Off the finished board the rows wait under the log, and Escape is not theirs.
      if (el.closest("[inert]") !== null) return;
      if ((e.target as Element | null)?.closest?.("[role=dialog]")) return;
      e.preventDefault();
      // The row that had the keyboard goes with the others.
      if (el.contains(document.activeElement)) button.current?.focus();
      toggle.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closes]);

  const shown =
    (open ? [mine, ...others] : [mine]).find((p) => p?.userId === pressed) ??
    null;
  /** Whose line is on the page. */
  const whose = (shown ?? mine)?.userId;

  const row = (one: SaidPersonality, text: string) => (
    <Row
      key={one.userId}
      who={one.userId}
      initial={initialOf(nameOf(one.userId))}
      text={text}
      line={one.userId === whose ? one.line : null}
      color={people.colorOf(one.userId)}
      pressed={pressed === one.userId}
      mine={one === mine}
      hint={hint}
      onPress={() => view.press(one.userId)}
      onPoint={(on) => view.point(on ? one.userId : null)}
    />
  );

  return (
    <section
      ref={root}
      className="ps"
      data-part="personalities"
      data-open={open ? "" : undefined}
      data-pressed={shown === null ? undefined : ""}
      aria-label={Copy.personality.everyoneName}
    >
      <span id={hint} className="sr-only">
        {Copy.personality.light}
      </span>
      {mine !== null && row(mine, yours(mine, tonight))}
      {open && others.length > 0 && (
        <div className="ps-others">
          {others.map((one) => row(one, theirs(one, nameOf(one.userId))))}
        </div>
      )}
      {/* The row that was pressed has the line in its name, which is not read out again as it changes. */}
      <p className="sr-only" aria-live="polite">
        {shown?.line}
      </p>
      {mine !== null && others.length > 0 && (
        <div className="ps-all">
          <Button
            ref={button}
            variant="secondary"
            size="lg"
            aria-expanded={open}
            onClick={view.toggle}
          >
            {open
              ? Copy.personality.onlyYou
              : others.length === 1
                ? nameOf(others[0]!.userId)
                : Copy.personality.everyone}
            <ChevronDownIcon data-icon="inline-end" aria-hidden />
          </Button>
        </div>
      )}
    </section>
  );
}

function Row({
  who,
  initial,
  text,
  line,
  color,
  pressed,
  mine,
  hint,
  onPress,
  onPoint,
}: {
  who: string;
  initial: string;
  text: string;
  /** Why, where it is this person's line that is on the page. */
  line: string | null;
  color: string;
  pressed: boolean;
  mine: boolean;
  hint: string;
  onPress: () => void;
  onPoint: (on: boolean) => void;
}) {
  const mouse = (on: boolean) => (e: PointerEvent) => {
    if (e.pointerType === "mouse") onPoint(on);
  };
  return (
    <button
      type="button"
      className="ps-row"
      data-who={who}
      data-mine={mine ? "" : undefined}
      aria-pressed={pressed}
      aria-describedby={hint}
      style={{ "--c": color } as CSSProperties}
      onClick={onPress}
      // A move, not an arrival: a row that appears under a still pointer lights nothing.
      onPointerMove={mouse(true)}
      onPointerLeave={mouse(false)}
    >
      <span className="ps-square" aria-hidden>
        <i />
        <b>{initial}</b>
      </span>
      <span className="ps-says">
        <span className="ps-name">{bind(text)}</span>
        {line !== null && <span className="ps-line">{bind(line)}</span>}
      </span>
    </button>
  );
}
