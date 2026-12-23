// A line at the foot of the grid after something a person may want back, a puzzle deleted or a panel
// closed, or a change that did not go in. It waits longer than a toast, holds still while it is
// pointed at or focused, and carries its Undo or another way on. The foot of the grid has one place for
// words, and autofill speaks there too: while a notice is up what autofill says waits behind it, with
// its buttons, and comes back (studio.css, "One place for words").
import { useCallback, useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { Cross2Icon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";

export interface NoticeMessage {
  readonly text: string;
  readonly undo?: () => void;
  /** Another way on, such as Unlock. */
  readonly action?: { readonly label: string; readonly run: () => void };
}
/** What is said now, then what waits for it to go. */
export type Notices = readonly NoticeMessage[];
const STAYS_MS = 8000;

const offers = ({ undo, action }: NoticeMessage): boolean =>
  undo !== undefined || action !== undefined;

/** The newest is said. One that offers something waits behind one that does not, and is said again. */
export const withNotice = (before: Notices, next: NoticeMessage): Notices =>
  offers(next) ? [next] : [next, ...before.filter(offers)];

export interface NoticeLine {
  readonly shown: Notices;
  readonly say: (message: NoticeMessage) => void;
  /** The one said now has gone. */
  readonly done: () => void;
}
export function useNotices(): NoticeLine {
  const [shown, setShown] = useState<Notices>([]);
  const say = useCallback(
    (message: NoticeMessage) =>
      setShown((before) => withNotice(before, message)),
    [],
  );
  const done = useCallback(() => setShown((before) => before.slice(1)), []);
  return { shown, say, done };
}

export function Notice({
  notices: { shown, done },
  under = "page",
  waits = false,
  style,
}: {
  notices: NoticeLine;
  /** What it stands at the foot of: the grid, a phone's row of tabs, or a page without a grid. */
  under?: "page" | "grid" | "tabs";
  /** Something else has the place for now. */
  waits?: boolean;
  style?: CSSProperties | undefined;
}) {
  const message = shown[0] ?? null;
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (message === null || held || waits) return;
    const timer = setTimeout(done, STAYS_MS);
    return () => clearTimeout(timer);
  }, [message, held, waits, done]);
  const button =
    message?.action ??
    (message?.undo === undefined
      ? null
      : { label: Copy.studio.actions.undo, run: message.undo });
  const go = (): void => {
    setHeld(false);
    done();
  };
  return (
    // The region is always there, so a screen reader hears what arrives in it.
    <div
      className="st-notice"
      role="status"
      data-under={under}
      data-waits={waits || undefined}
      style={style}
    >
      {message !== null && (
        <div
          className="st-notice-card"
          onPointerEnter={() => setHeld(true)}
          onPointerLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
        >
          <span className="min-w-0 flex-1">{message.text}</span>
          {button !== null && (
            <Button
              variant="secondary"
              size={under === "tabs" ? "lg" : "default"}
              onClick={() => {
                button.run();
                go();
              }}
            >
              {button.label}
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-lg"
            aria-label={Copy.studioMotion.bar.close}
            onClick={go}
          >
            <Cross2Icon />
          </Button>
        </div>
      )}
    </div>
  );
}
