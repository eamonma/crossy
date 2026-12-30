// What is said at the foot of the grid (@crossy/studio-desk says it): why a press did nothing, what a
// change came to, such as a panel closed, or what is so for now. News waits longer than a toast, holds
// still while it is pointed at or focused, and carries its Undo or another way on. The foot of the grid
// has one place for words, and autofill speaks there too: while a notice is up what autofill says waits
// behind it, with its buttons, and comes back (studio.css, "One place for words").
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { Cross2Icon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/studio";
import type { Says } from "@crossy/studio-desk";
import { Button } from "@/components/ui/button";
import { useSource } from "../grid/source";

const STAYS_MS = 8000;

export function Notice({
  says,
  under,
  waits = false,
  low = false,
  style,
}: {
  says: Says;
  /** What it stands at the foot of: the grid, or a phone's row of tabs. */
  under: "grid" | "tabs";
  /** Something else has the place for now. */
  waits?: boolean;
  /** There is no room kept for it under the grid. */
  low?: boolean;
  style?: CSSProperties | undefined;
}) {
  const [message = null] = useSource(says);
  // What is so for now stays until it is not.
  const news = message === null || message.kind === "now" ? null : message.key;
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (news === null || held || waits) return;
    const timer = setTimeout(() => says.dismiss(news), STAYS_MS);
    return () => clearTimeout(timer);
  }, [news, held, waits, says]);
  const button = message?.way;
  const go = (): void => {
    setHeld(false);
    if (news !== null) says.dismiss(news);
  };
  return (
    // The region is always there, so a screen reader hears what arrives in it.
    <div
      className="st-notice"
      role="status"
      data-under={under}
      data-waits={waits || undefined}
      data-low={low || undefined}
      data-standing={message?.kind === "now" || undefined}
      style={style}
    >
      {message !== null && (
        <div
          className="st-notice-card"
          onPointerEnter={() => setHeld(true)}
          onPointerLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
          // A press here leaves the keyboard where it was, and the caret in a clue.
          onMouseDown={(e) => e.preventDefault()}
        >
          <span className="min-w-0 flex-1">{message.text}</span>
          {button !== undefined && (
            <Button
              variant="secondary"
              size="lg"
              onClick={() => {
                button.run();
                go();
              }}
            >
              {button.label}
            </Button>
          )}
          {news !== null && (
            <Button
              variant="ghost"
              size="icon-lg"
              aria-label={Copy.studioMotion.bar.close}
              onClick={go}
            >
              <Cross2Icon />
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
